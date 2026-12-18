# Repository Guidelines

These rules apply throughout the repository, including library code, the demo, examples, and tests.

## Language

- Use English for all repository content, including code identifiers, comments, documentation, test names, and default user-facing text.

## Formatting and naming

- Use the repository's Prettier defaults.
- Separate functions, methods, and logically distinct blocks with one blank line. Leave one blank line after each complete export declaration or export block before the next code.
- Always use braces and a multiline body for `if`, `else if`, and `else`, including early returns.
- Use multiline block bodies for `useEffect` callbacks, even when they only return a cleanup function.
- Use descriptive English names for variables, parameters, and type parameters. Prefer `controller`, `event`, and `RenderedElement` to single-letter names.
- Extract meaningful string values and numeric literals into named constants. This includes file limits, timeout durations, status codes, and conversion factors. Use uppercase snake case for these constants and include units where relevant, such as `MAX_FILE_SIZE_BYTES` and `SUCCESS_TIMEOUT_MS`.
- Keep literals inline when their meaning is obvious from context, such as array indices and initial counter values.
- Reuse shared constants and logic when they represent the same concept or rule. Keep equal values separate when they serve different purposes.

## CSS

- Extract repeated colors, spacing values, and dimensions into shared CSS custom properties when they serve the same purpose.
