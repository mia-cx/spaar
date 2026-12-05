# Changesets

Each pull request that changes the app adds a changeset: run `pnpm changeset`, pick patch, minor or major, and describe the change for the changelog. On every push to main, the Release workflow deploys to staging and opens or updates the release pull request; merging that pull request versions the app and deploys it to production.
