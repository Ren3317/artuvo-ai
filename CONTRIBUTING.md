# How we work

Five people, one repo, and an AI app builder. These rules keep it from turning into chaos.

## Golden rules

1. **Never commit directly to `main`.** One task, one branch, one pull request (PR).
2. **Never commit secrets.** API keys, `.env` files and service-account JSON stay on your machine. Use `.env.example` for variable names.
3. **One AI Studio driver at a time.** Announce in the group chat before you prompt AI Studio and before you sync it to GitHub.
4. **Pull before you start, push before you stop.**
5. **Changes to `prompts/`, `firestore.rules` or `.env.example` need review by the repo owner.** These define our guardrails.

## Daily workflow

```bash
git checkout main
git pull
git checkout -b feature/short-description     # e.g. feature/consent-dialog
# ...make changes...
git add .
git commit -m "Add consent dialog"
git push -u origin feature/short-description
```

Then open a pull request on GitHub, link its issue with `Closes #12`, and ask a teammate to review.

## Branch names

| Prefix | Use for |
| --- | --- |
| `feature/` | New functionality |
| `fix/` | Bug fixes |
| `prompt/` | Changes to the system instructions |
| `docs/` | README, research notes, policies |

## Commit messages

Write a short sentence in the present tense: `Add feedback buttons`, `Fix Firestore rule for consents`. One logical change per commit.

## Pull request checklist

- The app still builds and runs
- No secrets in the diff
- If the prompt changed, the 10 tests in `prompts/test-cases.md` were re-run
- A teammate has reviewed it

## If you get a merge conflict

1. Run `git pull origin main` on your branch.
2. Open the conflicted files and find the markers `<<<<<<<`, `=======` and `>>>>>>>`.
3. Keep the lines you want and delete the markers.
4. Run `git add .`, then `git commit`, then `git push`.
5. Stuck? Ask the repo owner before forcing anything. Never use `git push --force` on `main`.

## Syncing with AI Studio

- Sync to a dedicated branch if the tool allows it, then open a PR into `main`.
- After a sync, pull the changes and test the app before anyone builds on top.
