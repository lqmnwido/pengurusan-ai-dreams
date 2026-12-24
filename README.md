# D-ReAMS Pengurusan AI

D-ReAMS Pengurusan AI is this project's LibreChat-based chat and AI management application.

This guide uses **http://localhost:2400** for the backend and built frontend. Run every command from the repository root unless stated otherwise.

## 1. What you need

| Dependency  | Purpose                                                                                             | Required?                           |
| ----------- | --------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Node.js     | Runs the application and builds its packages. Use the version in [`.nvmrc`](.nvmrc).                | Yes                                 |
| npm         | Installs dependencies and runs commands. The version is recorded in [`package.json`](package.json). | Yes                                 |
| MongoDB     | Stores users, conversations, agents, roles, and application settings.                               | Yes                                 |
| AI provider | Supplies models, for example an existing Ollama or OpenAI-compatible server.                        | To generate AI responses            |
| RAG server  | Extracts, indexes, and retrieves document content. Runs separately from this project.               | For document retrieval              |
| MinIO / S3  | Stores uploaded objects when S3 storage is selected. Local storage is the default.                  | Optional                            |
| Meilisearch | Provides conversation search.                                                                       | Optional                            |
| Redis       | Provides shared cache and stream coordination.                                                      | Optional for a single local backend |
| Keycloak    | Provides OpenID Connect sign-in.                                                                    | Optional                            |

MongoDB and the optional services must already be running and reachable. Starting the Node backend does not start these services. PostgreSQL/pgvector settings belong to the separate RAG server, while this application uses `MONGO_URI`.

## 2. Download and install

```bash
git clone https://github.com/lqmnwido/pengurusan-ai-dreams.git
cd pengurusan-ai-dreams
```

If you use nvm, select the repository's Node.js version:

```bash
nvm install
nvm use
```

Install the locked dependencies:

```bash
npm ci
```

Install once from the root. npm also installs the dependencies for the workspaces under `api`, `client`, and `packages`.

## 3. Create your `.env`

On a fresh checkout:

```bash
cp .env.example .env
```

If `.env` already exists, edit it instead of replacing it. The full reference is [`.env.example`](.env.example); configure the settings below first and leave unused integrations disabled or empty.

The backend automatically reads the root `.env`. You do not need to run a shell script or manually source the file. Exported process environment variables take precedence over the file. Restart the backend after changing its configuration.

Use `NAME=value` syntax, one setting per line. For example, use `admin_ai=admin_sistem@yopmail.com`, **not** `admin_ai:admin_sistem@yopmail.com`. Do not commit `.env` or copy real passwords into documentation.

### Basic local settings

Find and edit these entries in the copied `.env`; avoid adding duplicate definitions elsewhere in the file.

```dotenv
APP_TITLE="D-ReAMS Pengurusan AI"
HOST=localhost
PORT=2400
DOMAIN_CLIENT=http://localhost:2400
DOMAIN_SERVER=http://localhost:2400

MONGO_URI=mongodb://127.0.0.1:27017/LibreChat

ALLOW_EMAIL_LOGIN=true
ALLOW_REGISTRATION=false
ALLOW_SOCIAL_LOGIN=false
ALLOW_SOCIAL_REGISTRATION=false
ALLOW_PASSWORD_RESET=false

# Local HTTP only. Use secure cookies with HTTPS in production.
SESSION_COOKIE_SECURE=false

# Leave blank to disable automatic administrator assignment.
admin_ai=admin_sistem@yopmail.com

SEARCH=false
USE_REDIS=false
```

| Setting                     | Explanation                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_TITLE`                 | Application/browser title.                                                                                                                                                                                                           |
| `HOST`                      | Address the backend listens on. `localhost` accepts local connections. Use `0.0.0.0` inside a container or when listening on all IPv4 interfaces.                                                                                    |
| `PORT`                      | Backend listening port. This guide uses `2400`; the example file starts with `3080`.                                                                                                                                                 |
| `DOMAIN_CLIENT`             | URL users open in their browser. Used for frontend redirects.                                                                                                                                                                        |
| `DOMAIN_SERVER`             | URL used to reach the backend, including authentication routes. For the built application, it normally matches `DOMAIN_CLIENT`.                                                                                                      |
| `MONGO_URI`                 | MongoDB connection string, including database name. Use your database server's hostname, credentials, and authentication options when connecting remotely.                                                                           |
| `ALLOW_EMAIL_LOGIN`         | Enables local email/password authentication.                                                                                                                                                                                         |
| `ALLOW_REGISTRATION`        | Allows users to register through the application. The example above disables it; create your initial local account using the command below.                                                                                          |
| `ALLOW_SOCIAL_LOGIN`        | Enables configured external sign-in providers.                                                                                                                                                                                       |
| `ALLOW_SOCIAL_REGISTRATION` | Allows an external provider to create a local account on first sign-in.                                                                                                                                                              |
| `ALLOW_PASSWORD_RESET`      | Enables password reset. Configure email delivery before enabling it.                                                                                                                                                                 |
| `SESSION_COOKIE_SECURE`     | Set `false` for this local HTTP example. Use `true` with public HTTPS, or leave unset to use the application's default behavior.                                                                                                     |
| `admin_ai`                  | Account email granted the built-in `ADMIN` role after successful authentication when verified or explicitly bound using `admin_ai_user_id`. Displayed as **Super administrator**. It does not create an account or verify its email. |
| `SEARCH`                    | Enables Meilisearch conversation search.                                                                                                                                                                                             |
| `USE_REDIS`                 | Enables Redis-backed shared state. Keep disabled for the basic local setup.                                                                                                                                                          |
| `TRUST_PROXY`               | Controls trusted reverse-proxy hops. Review it for your deployment instead of assuming the example's `1` fits every proxy chain.                                                                                                     |

For a remote authenticated MongoDB, a connection might look like:

```dotenv
MONGO_URI=mongodb://APP_USER:URL_ENCODED_PASSWORD@DB_HOST:27017/LibreChat?authSource=admin
```

Replace every placeholder and use the `authSource` where that user was created. Encode special characters in the username/password as URL components.

### Generate persistent secrets

Generate values locally with:

```bash
node -e 'const { randomBytes } = require("node:crypto"); for (const [name, bytes] of [["JWT_SECRET", 32], ["JWT_REFRESH_SECRET", 32], ["CREDS_KEY", 32], ["CREDS_IV", 16]]) console.log(name + "=" + randomBytes(bytes).toString("hex"))'
```

Copy the four generated lines into the existing entries in `.env`:

| Setting              | Purpose                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`         | Signs application access tokens. Must also match the separate RAG server's `JWT_SECRET` when using that integration.        |
| `JWT_REFRESH_SECRET` | Signs refresh tokens used to renew a login session. Use a different value from `JWT_SECRET`.                                |
| `CREDS_KEY`          | Encrypts stored provider credentials; use the generated 64-character hexadecimal value.                                     |
| `CREDS_IV`           | Encryption initialization value expected by the credential configuration; use the generated 32-character hexadecimal value. |

Keep these values stable across restarts and replicas. Replacing JWT secrets invalidates sessions; replacing credential encryption values can prevent existing credentials from being decrypted. If secrets are left blank, startup can create temporary values in `.env.temp`; use explicit persistent values for a lasting installation.

## 4. Build and start

For the normal local setup, run:

```bash
npm run frontend
npm run backend
```

Then open **http://localhost:2400/login**.

| Command                  | What it does                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run frontend`       | Builds the shared packages and frontend into `client/dist`, then exits. Run on first setup and after frontend/shared-package changes. |
| `npm run backend`        | Starts the Node.js backend in production mode. It also serves the built frontend on `PORT`; keep this terminal running.               |
| `npm run backend:dev`    | Starts the backend with source watching for backend development. Rebuild changed TypeScript packages when needed.                     |
| `npm run frontend:dev`   | Starts the Vite frontend development server with hot reload. Requires the backend separately; see the development section.            |
| `npm run build:packages` | Rebuilds shared workspace packages without rebuilding the app frontend.                                                               |

Stop a foreground server with **Ctrl+C in its terminal**. If a backend is already running, stop it before starting another on the same port.

After running `npm run frontend` again, **restart the running backend**. The backend loads its HTML shell at startup; keeping an older process running after a rebuild can leave it referencing removed JavaScript files and cause a blank/loading page.

### Create the initial local administrator

After the first build, open another terminal in the repository root and run:

```bash
npm run create-user
```

Answer the prompts with the same email configured in `admin_ai`, a username, and a password. Mark the email verified only after confirming that you control the account. This is an operator command that writes to the configured MongoDB; it does not require public registration to be enabled.

Sign in using the **Akaun LibreChat** option when Keycloak is also offered. Following successful authentication, the matching verified account receives the `ADMIN` role and can open **Users & Roles** at `/control/user-roles` to manage other users' roles.

For an existing account, sign in normally. An unverified email requires the explicit `admin_ai_user_id` binding described below, even if `ALLOW_UNVERIFIED_EMAIL_LOGIN=true` permits ordinary sign-in.

To keep the embedded Keycloak form while using LibreChat-managed sessions, set `OPENID_PASSWORD_GRANT_ENABLED=true` and `OPENID_REUSE_TOKENS=false` in `.env`. Restart the backend and sign out/sign in again to replace old provider session cookies. Keycloak authenticates the sign-in; LibreChat manages session renewal and expiry. Keycloak session revocation does not necessarily end a LibreChat session immediately, and integrations that need forwarded Keycloak user tokens require separate configuration.

## 5. Configure the AI provider and application features

[`.env`](.env.example) supplies connection details and secrets. [`librechat.yaml`](librechat.yaml) configures application features, endpoint definitions, file storage strategy, and interface settings.

This checkout's YAML already defines an Ollama endpoint at `http://127.0.0.1:11434/v1`. Change that endpoint's `baseURL` and model list to match your server and installed models. The model names in YAML do not install the models or guarantee that they are available.

API Services is enabled in YAML with:

```yaml
interface:
  apiServices: true
```

Merge configuration changes into the existing YAML sections instead of duplicating a top-level key or replacing the rest of the file. Restart the backend after changing YAML. Existing database-backed provider/settings overrides may also affect the effective configuration shown in the management UI.

The shipped YAML also configures D-ReAMS `registration.pentadbiran` integration for Keycloak identity and role lookup. Review its gateway URL and role mapping when enabling SSO in another environment. Local account creation using `npm run create-user` is available for initial operator setup.

## 6. Optional integrations and their `.env` settings

Enable only the integrations your installation uses. The basic application can start without these services when their dependent features are disabled.

### Separate RAG server

```dotenv
RAG_API_URL=http://127.0.0.1:8000
```

| Setting                                    | Explanation                                                                        |
| ------------------------------------------ | ---------------------------------------------------------------------------------- |
| `RAG_API_URL`                              | HTTP address the LibreChat backend uses to reach the separate RAG service.         |
| `JWT_SECRET`                               | Must match the RAG service's secret so it can validate requests from this backend. |
| `RAG_OPENAI_API_KEY`, `RAG_OPENAI_BASEURL` | Optional overrides used by supported RAG requests; configure only when needed.     |

Configure PostgreSQL/pgvector, embeddings, and the RAG listening port in the **RAG server's own `.env`**. Those are separate from LibreChat's MongoDB and server port. If LibreChat runs in a container, `127.0.0.1` refers to that container: use the RAG service's reachable hostname/address instead.

### MinIO / S3 upload storage

LibreChat uses the existing AWS-compatible variable names for MinIO:

```dotenv
AWS_ENDPOINT_URL=http://127.0.0.1:9000
AWS_ACCESS_KEY_ID=YOUR_MINIO_ACCESS_KEY
AWS_SECRET_ACCESS_KEY=YOUR_MINIO_SECRET_KEY
AWS_REGION=us-east-1
AWS_BUCKET_NAME=librechat-uploads
AWS_FORCE_PATH_STYLE=true
```

| Setting                                      | Explanation                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `AWS_ENDPOINT_URL`                           | MinIO S3 API URL, including scheme and port. Use the S3 API port, not the MinIO console port.     |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credentials with access to the selected bucket.                                                   |
| `AWS_REGION`                                 | Region accepted by your S3-compatible service; use its configured region.                         |
| `AWS_BUCKET_NAME`                            | Bucket selected for LibreChat uploads. Create it and grant the required object permissions first. |
| `AWS_FORCE_PATH_STYLE`                       | Set `true` for a typical MinIO installation using path-style bucket URLs.                         |

Select S3 storage by adding/updating this top-level YAML setting:

```yaml
fileStrategy: s3
```

Without this selection, the default strategy remains local storage. Upload/download URLs may also need to be reachable by browsers or model providers, depending on the file operation.

Selecting a bucket does **not** automatically discover or index files in that bucket or other buckets. Existing external files need a separate ingestion workflow into the RAG/document pipeline.

### Keycloak sign-in

```dotenv
ALLOW_SOCIAL_LOGIN=true
ALLOW_SOCIAL_REGISTRATION=true
OPENID_ISSUER=https://keycloak.example.com/realms/YOUR_REALM
OPENID_CLIENT_ID=YOUR_CLIENT_ID
OPENID_CLIENT_SECRET=YOUR_CLIENT_SECRET
OPENID_SESSION_SECRET=YOUR_GENERATED_SESSION_SECRET
OPENID_SCOPE="openid profile email"
OPENID_CALLBACK_URL=/oauth/openid/callback
OPENID_BUTTON_LABEL=Keycloak
OPENID_AUTO_REDIRECT=false
OPENID_PASSWORD_GRANT_ENABLED=false
```

| Setting                                    | Explanation                                                                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENID_ISSUER`                            | Realm issuer URL used for provider discovery.                                                                                                                                            |
| `OPENID_CLIENT_ID`, `OPENID_CLIENT_SECRET` | Application client registered in Keycloak. For a public client, leave the secret empty and set `OPENID_USE_PKCE=true`.                                                                   |
| `OPENID_SESSION_SECRET`                    | Separate persistent session secret. Generate with `node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'`.                                                       |
| `OPENID_CALLBACK_URL`                      | Callback route. Register `http://localhost:2400/oauth/openid/callback` as an allowed redirect URI for this local setup.                                                                  |
| `OPENID_AUTO_REDIRECT`                     | Whether to redirect directly to the provider instead of displaying the login choices.                                                                                                    |
| `OPENID_PASSWORD_GRANT_ENABLED`            | Enables the separate Keycloak username/password form when `true`; requires compatible client/realm Direct Access Grant configuration. Leave `false` for the browser redirect flow above. |

Keep `ALLOW_EMAIL_LOGIN=true` if local sign-in must remain available. `ALLOW_SOCIAL_REGISTRATION=true` permits first-time SSO account creation; disable it if accounts must be provisioned beforehand.

### Conversation search, Redis, and email

| Feature             | Settings to configure                                                                                               | Explanation                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Conversation search | `SEARCH=true`, `MEILI_HOST=http://127.0.0.1:7700`, `MEILI_MASTER_KEY=YOUR_KEY`                                      | Use the URL and key of your existing Meilisearch server.                                                                                                                                         |
| Redis               | `USE_REDIS=true`, `REDIS_URI=redis://127.0.0.1:6379`                                                                | Points to an existing Redis server. Review the Redis section in `.env.example` for authentication, TLS, streams, or cluster settings.                                                            |
| SMTP email          | `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_ENCRYPTION`, `EMAIL_USERNAME`, `EMAIL_PASSWORD`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | Configure your mail server's connection and sender. Set `ALLOW_PASSWORD_RESET=true` only when delivery works. Leave credentials empty only if your SMTP server permits unauthenticated delivery. |
| Hosted AI providers | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_KEY`                                                                 | Set a server-side key for providers you use, or retain `user_provided` to let users supply their own keys where supported.                                                                       |

## 7. Frontend development with hot reload

Build once using `npm run frontend`. For development on a separate frontend port, change these URLs in `.env`:

```dotenv
PORT=2400
DOMAIN_CLIENT=http://localhost:3090
DOMAIN_SERVER=http://localhost:2400
```

Terminal 1 — backend:

```bash
npm run backend:dev
```

Terminal 2 — frontend (Linux/macOS):

```bash
HOST=localhost PORT=3090 BACKEND_PORT=2400 npm run frontend:dev
```

Open **http://localhost:3090/login**. The frontend proxies `/api` and `/oauth` requests to the backend on `2400`. The command's `PORT=3090` applies only to that frontend process; it does not change the backend `.env` port. `BACKEND_PORT` must match the backend port because Vite otherwise targets `3080`.

Restart development processes after changing `.env`. Changes to shared TypeScript packages may require `npm run build:packages` and a backend restart. To return to the built application, restore both domain URLs to `http://localhost:2400`, rebuild with `npm run frontend`, and restart with `npm run backend`.

## 8. Check startup and resolve common problems

```bash
curl -f http://localhost:2400/health
curl -f http://localhost:2400/readyz
```

`/health` reports that the HTTP server is responding. `/readyz` reports application readiness. Neither confirms that an optional AI provider, MinIO bucket, or document-retrieval request works end to end; test the feature you configured as well.

| Problem                                                       | What to check                                                                                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Blank page / loading forever after a build                    | Stop the old backend, complete `npm run frontend`, then start `npm run backend` again. Hard refresh the browser after the restart.              |
| `EADDRINUSE`                                                  | Another process is using `PORT`. Stop the correct existing process or choose another port and update the domain URLs.                           |
| MongoDB connection error                                      | Verify `MONGO_URI`, server availability, credentials, authentication database, and network access.                                              |
| Missing `@librechat/*` package build or missing `client/dist` | Run `npm ci`, then `npm run frontend` from the root.                                                                                            |
| Development frontend cannot reach API                         | Set `BACKEND_PORT=2400` in the frontend command and confirm the backend is running.                                                             |
| Login returns to the login page                               | Check public domain URLs, local HTTP cookie settings, and the configured authentication provider.                                               |
| Configured admin remains a normal user                        | Check `admin_ai`, email verification or `admin_ai_user_id` binding, and restart the backend; then sign in again.                                |
| RAG connection warning                                        | Start the separate RAG service and check `RAG_API_URL`, networking, and matching JWT secrets if using document retrieval.                       |
| JavaScript heap out of memory while building/typechecking     | Retry with more Node memory, for example `NODE_OPTIONS=--max-old-space-size=8192 npm run frontend`, on a machine with sufficient available RAM. |

## Managed datasets and saved AI tests

Open **AI → Datasets → Documents** (`/ai/datasets`, or `/ai/datasets/documents`) for the knowledge library. Use **New folder** to create saved folders, including nested paths such as `Finance/Policies`. The sidebar filters datasets by folder, including its subfolders; **Unfiled** shows datasets without a folder. Search and category filters run on the server across the full library, including paginated results. Folder, category and search selections survive reloads in the URL.

Choose **Add dataset** or edit a dataset to set its name, category, folder path, description, tags and indexed document membership. Enter a new category or folder path directly, or choose an existing suggestion. Categories and folder assignments are saved with the dataset. Use **Upload or replace a document** in the editor to index a new file or replace one in the dataset. The separate **Indexed documents** view searches the available document library, uploads documents and imports from configured external sources.

Folders and categories organize dataset records; they do not move original files or change MinIO object keys. Only empty folders can be deleted. Deleting a dataset keeps its indexed documents and source objects. Existing datasets remain available under All datasets and Unfiled without a migration.

The document library below the datasets still supports direct upload and configured API/MinIO imports. Dataset records organize RAG documents; they are not model fine-tuning jobs. Document indexing requires the separate RAG service.

Open **AI → Datasets → Sources** (`/ai/datasets/sources`) to browse configured external sources. Each allowed MinIO bucket has its own card. Open a card to browse folders and file metadata, search by object-path prefix, and use **Import to RAG** to index a selected document. Results load one page at a time; **Next** continues the listing and your browser's Back button returns to the previous view. The MinIO credentials need `s3:ListBucket` on allowed buckets to browse and `s3:GetObject` on documents to import. API sources still import by document path from Documents & RAG; they do not expose a bucket listing.

The `knowledgeBase.bucketPageSize` setting controls the maximum entries per page (default `100`, up to `1000`), and `knowledgeBase.browseTimeoutMs` bounds each listing request (default `10000` milliseconds). Browsing reads metadata; the separate RAG service is required for document indexing. Credentials and storage endpoints stay on the backend.

Open **AI → Testing** to select a model or agent and generate a response. Enter a result title and choose **Save test result** to persist the input, response, model configuration, elapsed time, and available token count. Unsaved runs remain transient. **Saved test results** (`/ai/testing/results`) lists saved snapshots and lets you reopen or delete them. Saved results and datasets are private to their owning user and tenant and are removed during account erasure.

Administrators can manage access through **AI → Access → Users & Roles** (`/ai/access/users`). The Users tab supports global name/email search and explicit Save/Cancel role assignment. The Roles tab creates custom roles with standard USER feature permissions and supports editing/deleting custom roles. The Groups tab creates local groups and manages their members; directory-managed groups are read-only here. Built-in roles and your own role remain protected.

Optional limits can be merged into the existing YAML sections:

```yaml
knowledgeBase:
  enabled: true
  datasetPageSize: 20
  maxDatasetFiles: 1000
endpoints:
  playground:
    enabled: true
    historyEnabled: true
    historyPageSize: 20
    maxSavedPromptChars: 100000
    maxResponseBytes: 4194304
```

`historyEnabled: false` disables saved-result APIs. `maxResponseBytes` also bounds the complete saved-result payload. Dataset updates use revisions: if another session changes a dataset, cancel and reopen the latest version before saving.

## Production notes

Build the frontend and packages before starting the runtime backend. A Dockerfile packages that build and runtime into an image; it does not replace the backend process. Use a process supervisor or container runtime to keep the backend running.

Set real HTTPS domain URLs, secure cookies, persistent secrets, and database/storage connections. In containers, use reachable service names rather than host-local `localhost` addresses. Persist MongoDB and file storage, and provide `.env` values through your deployment's environment/secret configuration. Never include the local `.env` in a committed image or repository.

## Project references

- [Full environment reference](.env.example)
- [Application configuration](librechat.yaml)
- [Contributor guidance](AGENTS.md)
- [Upstream LibreChat](https://github.com/LibreChat-AI/LibreChat)
- [License](LICENSE)

### Configured administrator account binding

If Keycloak reports `email_verified=false`, keep `admin_ai` set to the account email and set `admin_ai_user_id` to that existing LibreChat account’s MongoDB user ID. Both must match. This operator-controlled binding allows that exact authenticated account to receive ADMIN access; it does not verify the email or authorize other unverified accounts. Restart the backend after updating `.env`. The stored Pengguna/USER role is promoted on the next authenticated request.

The configured super administrator retains the built-in ADMIN role. Only this account can manage users, groups, role memberships, permission changes and capability grants. Ordinary administrators retain other admin features, including Operations. If no account matches the configuration, user management is unavailable until an operator configures the account.

### Pipeline workflows

Open **Konfigurasi AI → Pipeline** (`/ai/configuration/pipelines`). This replaces the Schedules tab in the AI configuration console; existing scheduled chat jobs remain separate.

- Choose **New pipeline**, enter a name and description, then choose **Add step**.
- Give each step a name, optional description, instructions, model and tools. Descriptions help people understand the workflow. Instructions tell the model what to do.
- Use the arrows to reorder steps, then choose **Save**. Open a saved card to edit it.
- In **Agents**, choose **Pipeline** and select a saved workflow, or choose **Direct model**. Chat runs configured steps in order and skips steps without a model.

Saving a workflow does not upload audio or submit media jobs. Saving a pipeline requires the existing Agents `USE` permission; definitions belong to their creator and tenant. Choosing an agent in a definition does not grant access to execute it. Concurrent edits use revisions to prevent overwrites.

Optional `librechat.yaml` configuration (restart the backend after changes):

```yaml
pipelines:
  enabled: true
  pageSize: 20
  maxSteps: 20
```

`pageSize` accepts 1–100, and `maxSteps` accepts 1–50. These defaults apply when the section is absent. Step settings are metadata for a future executor.

### Working across the AI workspace

Use **Find a page** in the workspace header to search the available pages. Administrators can jump directly to **Roles** or **Groups**; those selections are also preserved in the page URL.

- **Models** lists configured models and their capabilities, with direct links to testing.
- **Prompt library** has a searchable list and a preview. Choose **Test this prompt**, then select a model. The resolved prompt opens as editable test input; review any remaining variables before submitting it.
- **Saved results** opens a result alongside its list. **Open input in testing** restores the input and target model or agent. Current settings apply, and another test runs only when you submit it.
- **Agent testing** links to **Use in pipeline** and **Create API service**, preselecting the same agent. Pipeline cards can link back to testing their agent steps.
- **Dataset document counts** open the dataset's membership list. **Find in library** opens indexed documents filtered to that filename.
- **API Services** shows saved services first. Open **New API service** or edit a service to reveal its draft form. Publishing activates a saved draft. While changes are pending, the service card shows the live URL and request example separately from the draft. Unpublish before deleting a service. Set `AGENT_API_KEY` in your shell to use a copied request example. Search by service, route, method or agent, or filter by published services, drafts and pending changes. Services require both Agents `USE` and `CREATE` permissions. The API-key user must also retain access to the published agent.

Prompt and saved-input handoffs stay in memory, rather than URLs or browser storage. A full page reload clears an input handoff. Saved prompts, results, datasets, service drafts and pipeline definitions remain in the database. Pipeline execution is still a separate integration.


### JSON contracts for API services

Open **API Services**, edit a draft and enable **Structured JSON contract**. The selected agent (including its selected pipeline) supplies the instructions. Service fields describe only the integration input and output.

Enter an input example such as `{"nama":"","apa":"","siapa":""}` and an output list example such as `[{"nama":"","jawapan":""}]`. Field names are editable; examples use text, number, boolean or null values to define required field types. Supply exactly one output example object; real responses may contain multiple matching rows.

Save the draft and publish it. The service card displays copyable request and response examples for the published revision. POST clients send the input object directly; GET clients send the named fields as query parameters. Invocation-only structured calls return the JSON list directly; Full CRUD calls save it and return a record with the list under `output`. Invalid input returns HTTP 400 with `API_SERVICE_INPUT_INVALID`; invalid model output returns HTTP 502 with `API_SERVICE_OUTPUT_INVALID`. Update agent instructions if the model needs guidance to produce the requested output. Editing an agent affects its next invocation; service contract changes require publication. Existing services retain their chat-compatible format when the contract is disabled.


### Generated CRUD services

New API services enable **Full CRUD** by default. Configure the agent and JSON contract once, then save and publish. The form displays a short path such as `/agents/test/`; copied URLs and curl examples use the deployment base and `/api/v1/agents/test/`. The previous `/api/agents/v1/agents/test/` route remains an alias.

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/v1/agents/test/` | Generate and save a result; HTTP 201 returns the record. |
| GET | `/api/v1/agents/test/?offset=0&limit=20` | List the calling account's saved results. |
| GET | `/api/v1/agents/test/{id}` | Read one result. |
| PUT | `/api/v1/agents/test/{id}` | Replace saved input/output using `{revision, input, output}`. |
| DELETE | `/api/v1/agents/test/{id}?revision=1` | Delete the specified revision. |

A record contains `id`, `revision`, `input`, `output`, `createdAt` and `updatedAt`; the configured AI output list is under `output`. Updates and deletes reject stale revisions with HTTP 409. Reads and writes require an Agent API key and current access to the published agent. Records are isolated by account, tenant and service. Unpublishing disables all service endpoints; deleting a service deletes its records. Existing invocation-only services retain their original behavior until Full CRUD is explicitly enabled and published.

Use `apiServices: { pageSize: 20 }` in `librechat.yaml` to configure the default results page size (1–100). A caller can request a `limit` from 1–100. The service's JSON contract is required in CRUD mode; model output that fails validation is not saved.
