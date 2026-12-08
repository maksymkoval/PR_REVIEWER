# Team review rules

## R1. Functional components only
No React class components. Use function components with hooks.
- Bad: `class Badge extends React.Component { render() { ... } }`
- Good: `export const Badge = ({ label }: Props) => <span>{label}</span>;`

## R2. No `any`
Use precise types or `unknown` with narrowing. `any` disables type checking for everything it touches.
- Bad: `const parse = (input: any) => input.value;`
- Good: `const parse = (input: unknown) => (isRecord(input) ? input.value : undefined);`

## R3. Every new function has a test
A PR that adds an exported function or component without a matching test is incomplete. Cover the happy path and at least one edge case.

## R4. No `console.log` in production code
Use the project logger (`@/lib/logger`) so logs are structured and can be filtered. Never log secrets, tokens or personal data.

## R5. Absolute imports
Import from `@/...`, not relative parent paths.
- Bad: `import { db } from '../../lib/db';`
- Good: `import { db } from '@/lib/db';`

## R6. Functions under ~50 lines
Split longer functions into named helpers so each one does one thing.

## R7. Parameterized SQL only
Never build SQL with string concatenation or template literals containing input. Use the `db.query(sql, params)` placeholders.
- Bad: ``db.query(`SELECT * FROM users WHERE id = '${id}'`)``
- Good: `db.query('SELECT * FROM users WHERE id = $1', [id])`

## R8. Secrets come from the environment
API keys, tokens and passwords are read from `process.env` (validated at startup), never hardcoded or exported from a module.

## R9. Validate external input at the boundary
Request bodies, query params and webhook payloads are parsed with a Zod schema before use. Code past the boundary works with typed data only.

## R10. Money is stored in integer cents
Never use floating-point arithmetic for money. Store and compute amounts as integer cents and round once, explicitly.
- Bad: `order.total = order.total * 0.9;`
- Good: `order.totalCents = Math.round(order.totalCents * 0.9);`

## R11. Don't mutate arguments
Functions return new objects instead of mutating the ones they receive.
- Bad: `order.total = discounted; return order;`
- Good: `return { ...order, total: discounted };`

## R12. Handle the not-found case explicitly
A lookup that can return nothing must be checked before use. Throw a domain error (`NotFoundError`) or return a typed result; never let `undefined` flow on.

## R13. No commented-out code
Delete dead code. Git history keeps it.

## R14. Hooks follow the rules of hooks
Call hooks only at the top level of components or custom hooks, never inside conditions or loops. Custom hooks start with `use`.

## R15. Effects declare all dependencies
`useEffect`, `useMemo` and `useCallback` list every value they read. Don't silence `react-hooks/exhaustive-deps`.

## R16. Lists have stable keys
Use a stable id as `key`, never the array index for lists that can reorder or change.

## R17. Accessible interactive elements
Clickable things are `<button>` or `<a>`, not `<div onClick>`. Images have `alt`. Form inputs have a label.

## R18. Named exports only
No default exports. Named exports keep imports greppable and renames safe.

## R19. Errors are not swallowed
No empty `catch` blocks. Either handle the error meaningfully, or rethrow with context.
- Bad: `try { await sync(); } catch {}`
- Good: `try { await sync(); } catch (error) { throw new SyncError('sync failed', { cause: error }); }`

## R20. Async calls are awaited or explicitly fire-and-forget
No floating promises. If a promise is intentionally not awaited, mark it with `void` and handle its rejection.

## R21. Authorization on every mutating endpoint
Every API route or server action that changes data checks that the current user is allowed to change that specific resource, not just that they are logged in.

## R22. No `dangerouslySetInnerHTML` with untrusted content
If HTML must be rendered, sanitize it with the shared `sanitizeHtml` helper first.

## R23. Feature code stays in its feature folder
Code under `src/features/<name>` imports only from its own folder, `@/lib` and `@/types`, never from another feature.

## R24. Database migrations are backward compatible
A migration must not break the currently deployed code: add columns as nullable or with defaults, and drop columns only in a later release.
