# Family chore chart

A small website for a family's weekly chores, allowance and calendar. Each person signs in with their own name and password.

- **Kids** tick their own chores, use their monthly mulligan, and see everyone's progress. They can't change setup, approve weeks, or tick for someone else.
- **Parents** do everything, including approving weeks, recording payments, events and setup.

GitHub Pages serves these files. Firebase holds the logins and the saved chores. **Keep names, logins and passwords out of this repository, because it is public.**

## Set up

Firebase (console.firebase.google.com), on the free Spark plan:

1. Create a project. Google Analytics isn't needed.
2. **Firestore Database**: create a database in production mode. On its **Rules** tab, paste your filled-in copy of `firestore.rules` and publish.
3. **Authentication**: turn on the **Email/Password** sign-in method. Under **Settings**, then **User actions**, turn off letting people create or delete accounts.
4. **Authentication**, then **Users**: add one user per person. The address is their short name plus `@example.com`, such as `dad@example.com`, and must match the rules. Choose a different password for each person.
5. **Project settings**, then **Your apps**: add a web app (no Firebase Hosting). Copy the settings it shows and paste them over the line in `firebase-config.txt`. Those settings only say which project to use, so they can be public. The logins and `firestore.rules` protect the data.

GitHub:

6. **Settings**, then **Pages**: deploy from a branch, `main`, folder `/ (root)`.

Then open the site, sign in as a parent and type the kids' names, in the same order as their logins in the rules.

**Forgotten password:** delete that user in Firebase and add them again with the same address. Their chores and money stay.

## Files

| File | What it does |
|---|---|
| `main.js` | Sign-in, and finding out who signed in |
| `app.js` | The chart itself |
| `store.js` | Saving to Firestore |
| `firestore.rules` | Who may read and change what (template) |
| `vendor/` | Firebase JavaScript SDK 13.5.1, Apache License 2.0, unchanged except for local import paths |
| `fonts/` | Grandstander and Atkinson Hyperlegible, SIL Open Font License |
| `tests/` | Checks of `firestore.rules`, run by GitHub on every change |
