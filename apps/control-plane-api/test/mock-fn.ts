import { jest } from "@jest/globals";

/**
 * A loosely-typed jest mock, usable with `.mockResolvedValue`/
 * `.mockReturnValue`/`.mockRejectedValue` without declaring every mocked
 * collaborator's exact function signature.
 *
 * `@jest/globals`' `jest.fn()`/`jest.Mock` are strictly typed against the
 * function-signature generic (`jest-mock`'s `Mock<T extends FunctionLike>`,
 * NOT `@types/jest`'s old, permissive `Mock<T = any, Y = any, C = any>`):
 * with no signature given, `T` defaults to `(...args: unknown[]) => unknown`,
 * and `MockInstance#mockResolvedValue`'s `ResolveType<T>` conditional type
 * collapses to `never` because that default return type is not a
 * `Promise<...>` — confirmed via a real red/green repro during apply (Batch
 * 5). Declaring the real signature of every hand-rolled repository/service
 * test double per call site would be pure boilerplate for zero type safety
 * gain (these are test doubles, not production code), so this ONE `any` is
 * centralized here rather than repeated across every `*.spec.ts` file.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see comment above; the sole sanctioned `any` for unit-test mocks
export type AnyMock = jest.Mock<(...args: any[]) => any>;

/** `jest.fn()` typed as `AnyMock` — see the type's own doc comment for why. */
export function mockFn(): AnyMock {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see AnyMock's doc comment
  return jest.fn<(...args: any[]) => any>();
}
