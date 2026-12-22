# Native LibreChat document search

Employees use LibreChat for login, conversations and uploads. An Ollama chat
uses LibreChat's agent runtime to call File Search. The RAG API indexes document
passages in PostgreSQL with pgvector and retrieves passages for the chat model.
Ollama serves both chat and embeddings on the host.

```mermaid
flowchart LR
    Employee --> LibreChat["LibreChat · login, chat, uploads"]
    LibreChat --> Runtime["LibreChat agent runtime"]
    Runtime --> Chat["Ollama · local chat model"]
    Runtime --> RAG["RAG API · document indexing and retrieval"]
    RAG --> Embeddings["Ollama · local embeddings"]
    RAG --> Postgres["PostgreSQL + pgvector"]
    LibreChat --> Files["Local upload storage"]
    LibreChat --> Mongo["MongoDB · conversations and users"]
```

## Start on Linux

Install PostgreSQL server tools with the pgvector extension for that server
version, Git and uv with Python 3.12. Start the existing native MongoDB and
Ollama installations. This workspace's MongoDB URI uses port 27018 and Ollama
uses port 11434.

The standalone RAG project lives at `~/Projects/rag-server`. It loads its own
`.env`, including `RAG_HOST`, `RAG_PORT`, database settings, embeddings and the
`JWT_SECRET` matching LibreChat. See its root `README.md` for installation and
container deployment.

Configure the existing PostgreSQL server in RAG's `.env` using `POSTGRES_HOST`,
`POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`, with
`POSTGRES_USE_UNIX_SOCKET=false`. PostgreSQL must already be running and
reachable. Start the API from its project root:

```sh
cd ~/Projects/rag-server
.venv/bin/python -m app
```

RAG does not start or stop PostgreSQL. Its old local database files have been
preserved under `data/postgres`; the local database management helper was removed.

From the LibreChat project root, start or restart the native backend with `npm run backend`. The local
configuration points it at `http://127.0.0.1:8000`. The configured embedding
model is `qwen3-embedding:0.6b`. Keep the embedding model consistent for an
existing index or re-index documents into a fresh collection when changing it.

## D-ReAMS development sign-in

Open `http://localhost:2400/login` for the LibreChat username and password form
and the **Sign in with MyDigital ID** button. The form uses Keycloak's Direct
Access Grant, which must be enabled for the configured client. If Keycloak
reports a required account action, LibreChat prompts the employee to contact
their administrator. MyDigital ID uses the shell's provider alias and the
PKCE redirect flow. Keycloak must allow
`http://localhost:2400/oauth/openid/callback` as a
redirect URI for the configured client. Stop the memorial shell before starting
LibreChat on the same port.

LibreChat reuses the Keycloak session tokens it receives at sign-in. When
`registration.pentadbiran` is configured, LibreChat checks the user's
Pentadbiran assignments at sign-in. Role `01` grants LibreChat Admin and the
account menu shows its Pentadbiran name. If the assignment is removed, the
next sign-in removes the Admin role. Company document access still requires
authorization in the retrieval service.

The RAG project's single `Dockerfile` builds an API-only image; PostgreSQL runs
separately and configuration arrives through environment variables.

## Ask a question about a document

1. Start a chat with a local model that supports tools, such as `llama3.2:3b`.
2. Open the composer attachment menu and choose **Upload for File Search**.
3. Wait for the upload to finish, then ask a question about the document.
4. Open the citations in the response to inspect the retrieved passages.

Use the same conversation for follow-up questions about its files. This setup
uses LibreChat's per-chat attachments and local file storage. The wider
architecture still needs company-specific configuration for an orchestrator,
specialized MCP agents, ASR, vision, report and automation workflows, Temporal,
MinIO, sandbox execution and internal REST APIs.

## Knowledge Base

Open **Knowledge Base** in the sidebar to upload a document or import a file
from an external source. After indexing, choose the document from **My Files**
in the chat composer. Each import creates a private indexed attachment owned
by the importing user.

Configure the source entries in `librechat.yaml` and restart LibreChat. Each
entry lists the LibreChat roles allowed to import from it. The API entry
accepts a relative document path under its configured URL and expects a GET
response containing the document. The MinIO entry accepts an object key in any
of its listed buckets. Add a separate entry for each additional MinIO server.

```yaml
knowledgeBase:
  enabled: true
  sources:
    - id: archive
      name: Company archive
      kind: api
      roles: [ADMIN]
      baseUrl: https://archive.company.example/api/documents
      authorizationEnv: ARCHIVE_API_AUTHORIZATION
    - id: records
      name: Records storage
      kind: minio
      roles: [ADMIN]
      endpoint: https://minio.company.example
      accessKeyIdEnv: RECORDS_MINIO_ACCESS_KEY
      secretAccessKeyEnv: RECORDS_MINIO_SECRET_KEY
      buckets: [company-policies, records-archive]
```

Set the named credentials in `.env`. The API authorization variable holds the
complete Authorization value, including the scheme, when the API requires it.
Give the MinIO credentials read access to the named buckets. Configured HTTPS
endpoints and loopback HTTP endpoints are supported. Imports copy an individual
document at the time of the request. Bucket-wide indexing and automatic source
synchronization are separate from this import flow.
