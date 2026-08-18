import { UnauthorizedException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { ROUTE_ARGS_METADATA } from "@nestjs/common/constants.js";

import type { AuthenticatedUser } from "./auth.types.js";
import { CurrentUser } from "./current-user.decorator.js";

/** The exact signature `createParamDecorator` wraps in current-user.decorator.ts. */
type CurrentUserFactory = (data: unknown, context: ExecutionContext) => AuthenticatedUser;

/**
 * Official Nest testing pattern for a `createParamDecorator`-built decorator
 * (https://docs.nestjs.com/custom-decorators#testing): applying the
 * decorator (as a FACTORY — `@CurrentUser()`, not `@CurrentUser`) to a
 * throwaway class method captures its internal factory function in Nest's
 * own route-args reflect-metadata, which we then invoke directly — no need
 * to refactor the real source file just to make it testable.
 */
function getParamDecoratorFactory(decorator: (...args: unknown[]) => ParameterDecorator): CurrentUserFactory {
  class TestDecoratorHost {
    public test(@decorator() _value: unknown): void {
      /* noop */
    }
  }
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, TestDecoratorHost, "test") as Record<
    string,
    { factory: CurrentUserFactory }
  >;
  const [key] = Object.keys(args);
  return args[key as keyof typeof args]!.factory;
}

describe("CurrentUser decorator", () => {
  function buildContext(user: unknown): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  it("returns request.user when present (the sole sanctioned source of organizationId)", () => {
    const factory = getParamDecoratorFactory(CurrentUser);
    const authenticatedUser: AuthenticatedUser = { userId: "user-1", organizationId: "org-1" };

    const result = factory(undefined, buildContext(authenticatedUser));

    expect(result).toBe(authenticatedUser);
  });

  it("throws UnauthorizedException when request.user is missing (failsafe for a @Public()+@CurrentUser() misuse)", () => {
    const factory = getParamDecoratorFactory(CurrentUser);

    expect(() => factory(undefined, buildContext(undefined))).toThrow(UnauthorizedException);
  });
});
