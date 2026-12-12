# Les workspace host

The approved workspace spec is step 1 of `web/.tasks/20261212-les-integration.md`. This clone starts from Les `replica-smoke` at `00a6a93`, which descends from `main` at `6065c6f` and supplies the verified Vite/SystemJS build. The current intake baseline is remote `develop` at `a0cf94d` (v1.2.0). It owns the workspace UI, routes, state and child loaders.

1. Settings and unit tests. `src/lesSettings.ts`, `tests/les-settings.test.js`, `.tasks/fixtures/fire-settings.json`. Read Fire.app's public virtual module. Scope overrides to Les and validate the app, origin, path and version before forwarding them. Preserve intake defaults for unconfigured settings.
2. Fire mount and development entry. `src/entry.tsx`, `src/dev.tsx`, `src/Screen.tsx`. Replace the placeholder with a delegated mount. Pass settings to intake's `mountHosted(element, options)`, call its public `unmount()`, and handle cancellation, errors and retries without reusing stale outlets.
3. Development and preview setup. `index.html`, `public/preview.html`, `README.md`. Keep the Fire pathname and hash deep links. Document the admin settings and release order, including rollback to the published smoke build. Record the runtime contract in `.orca/PROJECT_DNA.md`.
4. Browser verification. `package.json`, `package-lock.json`, `tests/fire.browser.cjs`. Drive Fire.app 1.8.4 with the production Les bundle and check route entry, leave and re-entry, deferred work, Retry, and the settings the shell receives. With the independently built intake adapter bundle, open the real shell and exercise its child loaders against synthetic services and public child artifacts.

Settings → Fire mount → preview and browser verification. The companion intake adapter is a dependency of the real-shell browser check and release. Les only changes its own repo. Existing standalone application routes and published versions are outside the change.

The acceptance commands are `npm ci`, `npm run typecheck`, `npm test`, `npm run build:prod`, `npm run test:fire`, and `LES_INTAKE_DIST=/absolute/path/to/meetings-intake/dist npm run test:fire` when the companion build is available. Open a PR into Les `develop` for independent review. The coordinator handles merge and release.
