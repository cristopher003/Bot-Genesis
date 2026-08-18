import type { ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
// See auth.service.spec.ts / test/mock-fn.ts for why this explicit import is
// required under this repo's real ESM Jest setup (`jest` is not an implicit
// module global) — `jest.spyOn` itself is used directly here since it infers
// a properly typed spy from `parentProto`'s real property type below.
import { jest } from "@jest/globals";

import { mockFn } from "../../test/mock-fn.js";
import { JwtAuthGuard } from "./jwt-auth.guard.js";
import { IS_PUBLIC_KEY } from "./public.decorator.js";

/**
 * `JwtAuthGuard extends AuthGuard("jwt")`, so `super.canActivate` lives on
 * the parent prototype in the chain (`Object.getPrototypeOf(JwtAuthGuard.prototype)`).
 * Spying there intercepts the `super.canActivate(context)` call inside
 * `JwtAuthGuard#canActivate` without needing to invoke real passport-jwt
 * strategy logic — exactly the boundary design.md's testing strategy draws
 * ("mocked at the repository/collaborator boundary, not the deepest internal").
 */
describe("JwtAuthGuard", () => {
  let superCanActivateSpy: ReturnType<typeof jest.spyOn>;
  let handler: () => void;
  let clazz: new () => unknown;

  function buildContext(): ExecutionContext {
    return {
      getHandler: () => handler,
      getClass: () => clazz,
      switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    handler = function protectedHandler(): void {
      /* noop */
    };
    clazz = class ProtectedController {};
    const parentProto = Object.getPrototypeOf(JwtAuthGuard.prototype) as {
      canActivate: (...args: unknown[]) => unknown;
    };
    superCanActivateSpy = jest.spyOn(parentProto, "canActivate").mockReturnValue(true);
  });

  afterEach(() => {
    superCanActivateSpy.mockRestore();
  });

  function makeReflector(returnValue: boolean | undefined): Reflector {
    return { getAllAndOverride: mockFn().mockReturnValue(returnValue) } as unknown as Reflector;
  }

  it("@Public() short-circuits to true WITHOUT invoking passport (super.canActivate never called)", () => {
    const reflector = makeReflector(true);
    const guard = new JwtAuthGuard(reflector);

    const result = guard.canActivate(buildContext());

    expect(result).toBe(true);
    expect(superCanActivateSpy).not.toHaveBeenCalled();
  });

  it("delegates to super.canActivate (real passport-jwt path) when no @Public() metadata is present", () => {
    const reflector = makeReflector(undefined);
    const guard = new JwtAuthGuard(reflector);

    const result = guard.canActivate(buildContext());

    expect(result).toBe(true);
    expect(superCanActivateSpy).toHaveBeenCalledTimes(1);
  });

  it("delegates to super.canActivate when @Public() metadata is explicitly false", () => {
    const reflector = makeReflector(false);
    const guard = new JwtAuthGuard(reflector);

    guard.canActivate(buildContext());

    expect(superCanActivateSpy).toHaveBeenCalledTimes(1);
  });

  it("reads metadata with getAllAndOverride([handler, class]) — handler-level wins over class-level by construction", () => {
    const reflector = makeReflector(true);
    const guard = new JwtAuthGuard(reflector);
    const context = buildContext();

    guard.canActivate(context);

    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [handler, clazz]);
  });
});
