# Team review rules

1. **Functional components only.** No React class components.
2. **No `any`.** Use precise types or `unknown` with narrowing.
3. **Every new function has a test.** A PR that adds a function without a matching test is incomplete.
4. **No `console.log` in production code.** Use the project logger.
5. **Absolute imports.** Import from `@/...`, not `../../...`.
6. **Functions under ~50 lines.** Split longer functions into named helpers.
