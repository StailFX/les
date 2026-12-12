# Les

Les is a Fire.app host for the existing Replica workspace. Its production SystemJS entry reads the public Fire virtual module, resolves Les settings, and calls the public `mountHosted(element, options)` export from the registered meetings-intake module. Intake owns UI, hash routes, workspace data and the three child loaders. Les calls the corresponding intake `unmount()` when Fire leaves the route. Intake's original Fire mount remains the entry for its standalone URL.

The host accepts only app-specific index artifacts on the BroJS CDN, same-origin paths under the matching child module directory, and API bases on the Replica server or current origin. Missing or invalid settings leave intake's existing defaults in place.
