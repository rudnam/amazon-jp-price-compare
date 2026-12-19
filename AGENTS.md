# Notes for AI agents

Chrome extension (Manifest V3) comparing Amazon.co.jp prices against Yahoo! Shopping, Rakuten, and Kakaku.com.

## Before making changes

- **State your plan and confirm first.** Before editing files, running state-changing commands (git, PRs, deploys, browser actions), or installing tools, briefly explain what you plan to do and wait for the user to confirm—unless the user explicitly tells you to go ahead without asking.
- **Preview UI changes before implementing.** For any visible UI change (popup or injected price UI), render a visual preview/mockup of what it will look like first (e.g., an inline interactive HTML mockup) and get the user's sign-off before changing the actual UI code.

## Show the user what changed

The user reviews changes in the pull request—not by deploying them, and not in long chat recaps.

- **Present changes in the PR first, chat second.** Put the full summary of what changed, why, verification results, and any visual walkthroughs/reports in the **PR description** and **PR Artifacts tab** (`gh pr-artifact publish` for custom reports/walkthroughs, plus the CI-published `web-screenshots`). Keep the chat reply brief: link to the PR (and its Artifacts tab when relevant), highlight only key decisions or open questions, and avoid repeating the full PR write-up in chat.
- On pull requests, CI captures popup screenshots (English and Japanese) and publishes them as `web-screenshots` to the PR's **Artifacts** tab alongside the `e2e-results` workflow artifact.
