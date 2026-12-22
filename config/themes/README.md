# D-ReAMS theme

`dreams.yaml` contains a deployment theme based on the supplied D-ReAMS dashboard:
navy navigation, a lavender canvas, white panels, indigo actions, and compact rounded
corners. It includes a matching dark palette and uses the bundled Inter font.

Merge its `interface.theme` section into your deployment's `librechat.yaml`, preserving
other configuration. The local configuration in this workspace already includes it.
Rebuild the frontend (`npm run frontend`) and restart LibreChat after applying the source
changes. Select Light in Appearance for the palette closest to the reference image.
High-contrast modes retain their own accessibility palettes.

The theme changes LibreChat's appearance while retaining its chat layout and navigation.
Remove `interface.theme` to restore the previous theme selection. The deployment theme
does not overwrite users' saved theme preferences.

Sidebar foreground roles are separate from page text so a dark sidebar stays readable
on a light page. They default to the existing text roles for other themes. The shared
`data-theme-region="sidebar"` primitive applies those foregrounds on both desktop and mobile; menus
and dialogs portaled outside the sidebar retain the page palette.
