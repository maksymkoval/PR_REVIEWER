# Default review rules

Rules that hold for almost any team. To review against your team's own conventions, write your rules in the
same format and point `RULES_FILE` (or the action's `rules-file` input) at that file.

## U1. Parameterized queries only
Never build SQL or other queries by concatenating or interpolating input. Pass values as parameters.
- Bad: ``db.query(`SELECT * FROM users WHERE id = '${id}'`)``
- Good: `db.query('SELECT * FROM users WHERE id = $1', [id])`

## U2. Secrets come from configuration
API keys, tokens and passwords are read from the environment or a secret store, never hardcoded, committed or exported from a module.

## U3. Validate external input at the boundary
Request bodies, query and URL params, webhook payloads and third-party API responses are validated before use. Invalid input gets a clear error or a safe default, not a crash deep inside the code.

## U4. Authorization on every mutating action
Every endpoint or server action that changes data checks that the current user may change that specific resource, not just that they are logged in.

## U5. No unsanitized HTML from untrusted sources
Don't render user or API content as HTML (`dangerouslySetInnerHTML`, `innerHTML`, `v-html`) unless it is sanitized first.

## U6. Money is stored in integer minor units
Never use floating-point arithmetic for money. Store and compute amounts as integer cents (or the currency's minor unit) and round once, explicitly.
- Bad: `order.total = order.total * 0.9;`
- Good: `order.totalCents = Math.round(order.totalCents * 0.9);`

## U7. Handle the not-found and empty cases
A lookup that can return nothing, an empty list, `0` or an empty string is handled explicitly before use. Don't let `undefined` flow on, and don't treat `0` or `''` as missing by accident.
- Bad: `if (price) show(price);` (hides a price of 0)
- Good: `if (price !== undefined) show(price);`

## U8. Errors are not swallowed
No empty `catch` blocks. Handle the error meaningfully or rethrow it with context.
- Bad: `try { await sync(); } catch {}`
- Good: `try { await sync(); } catch (error) { throw new Error('sync failed', { cause: error }); }`

## U9. Async calls are awaited or explicitly fire-and-forget
No floating promises. If a promise is intentionally not awaited, mark it (e.g. with `void`) and handle its rejection.

## U10. No `any` in new code
Use precise types, or `unknown` with narrowing. `any` turns off type checking for everything it touches.
- Bad: `const parse = (input: any) => input.value;`
- Good: `const parse = (input: unknown) => (isRecord(input) ? input.value : undefined);`

## U11. No debugging leftovers or commented-out code
Remove `debugger` statements, `console.log` calls added for debugging, and commented-out code. Git history keeps old code.

## U12. Don't log secrets or personal data
Logs never contain tokens, passwords, API keys or personal data such as emails, phone numbers or addresses.

## U13. Hooks follow the rules of hooks
Call React hooks only at the top level of components or custom hooks, never inside conditions, loops or callbacks.

## U14. Effects declare all dependencies
`useEffect`, `useMemo` and `useCallback` list every value they read. Don't silence `react-hooks/exhaustive-deps`.

## U15. Lists have stable keys
Use a stable id as `key`, not the array index, for lists that can reorder, filter or change.

## U16. Interactive elements are accessible
Clickable things are `<button>` or `<a>`, not `<div onClick>`. Images have `alt` text, form inputs have labels, and icon-only buttons have an accessible name.

## U17. Database migrations are backward compatible
A migration must not break the code that is currently deployed: add columns as nullable or with defaults, and drop or rename columns only in a later release.
