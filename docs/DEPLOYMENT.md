# Deploying SnowVR to GitHub Pages

This guide outlines how to publish **SnowVR** to GitHub Pages so users can try the live WebXR demo directly from their browser or Meta Quest 3 headset.

---

## ⚡ Automated deployment with GitHub Actions

SnowVR includes a pre-configured GitHub Actions workflow in [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).

### Step-by-Step Setup:
1. Push your repository code to GitHub:
   ```bash
   git add .
   git commit -m "Configure GitHub Pages deployment"
   git push origin main
   ```
2. On GitHub, navigate to your repository **Settings** -> **Pages**.
3. Under **Build and deployment** -> **Source**, select **GitHub Actions**.
4. Every push to `main` runs the unit tests, builds the game, plays it in a real browser on eight machines at once, and only then publishes it to:
   `https://<YOUR_GITHUB_USERNAME>.github.io/SnowVR/`

---

## 🥽 Testing the Live GitHub Pages Demo in WebXR

1. Open Meta Quest Browser inside your Meta Quest 3 headset.
2. Navigate to your GitHub Pages URL: `https://<YOUR_GITHUB_USERNAME>.github.io/SnowVR/`
3. Click **🥽 Enter VR** to launch the full 6DOF immersive snow playground!

## Publishing a release

Release commits are validated, pushed to `main`, and tagged with the package
version:

```bash
npm run validate
git tag -a v0.1.0 -m "SnowVR v0.1.0"
git push origin main
git push origin v0.1.0
```

The `main` push deploys GitHub Pages through the workflow above. The matching
GitHub release uses the corresponding section of [`CHANGELOG.md`](../CHANGELOG.md)
as its release notes.
