# HomePulse

- Prepare changes locally and give the user a concise Danish summary and a working demo before publication. Wait for explicit GO before publishing or pushing unless the task already authorises it.
- Keep the README short, in English, with a current screenshot of the actual card. Use the fictional setup in demo/showcase.json and anonymous states. Keep the public screenshot distinct from the user's dashboard, including group layout and devices. Run npm run build and npm run screenshot when updating the demo or renderer.
- Maintain meaningful regression tests for changed behaviour, including Masonry widths and user interactions. Keep the GitHub Actions regression and publication jobs visible in GitPulse. Include the version in the PR and merge titles.
- For a release, update package.json, package-lock.json and CHANGELOG.md together. Respect branch protection. Verify the release asset and report the checks, link, limitations and cleanup in Danish.
- Keep local fixtures, private entity IDs, uploaded images, dependencies, screenshots from tests and generated bundles out of Git. Only homepulse-card.js belongs in the downloadable release.
