import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
// napi-rs prebuilt native binding. Named ESM imports work because napi-rs
// emits statically-analysable `module.exports.x = x` (cjs-module-lexer picks
// them up). If a future release breaks that, apply the `createRequire`
// pattern already used in packages/flow-schema/src/validators.ts.
import { hash, verify, type Algorithm } from "@node-rs/argon2";
import type { AuthTokenResponse } from "@bot-genesis/shared-types";

import { isUniqueViolation } from "../common/db-errors.js";
import type { JwtPayload } from "./auth.types.js";
import type { LoginDto } from "./dto/login.dto.js";
import type { RegisterDto } from "./dto/register.dto.js";
import { UsersRepository } from "./users.repository.js";

/**
 * `@node-rs/argon2`'s `Algorithm` is an AMBIENT `const enum`
 * (`node_modules/@node-rs/argon2/index.d.ts`). This app's `tsconfig.json` has
 * `isolatedModules: true` (required by ts-jest's per-file ESM transpilation),
 * under which VALUE access to a const enum member (`Algorithm.Argon2id`) is a
 * compile error (TS2748) — the transpiler cannot inline it without
 * whole-program type info. Design.md's snippet used `Algorithm.Argon2id`
 * directly; that does not compile in THIS repo's real config. Fix: pin the
 * numeric value with a type annotation (type-only references are erased, so
 * they're unaffected) — `Argon2id = 2` per the .d.ts above, and comment the
 * mapping so a future napi-rs release can be cross-checked.
 */
const ARGON2ID_ALGORITHM: Algorithm = 2; // Algorithm.Argon2id

/** OWASP Password Storage Cheat Sheet, argon2id: m=19 MiB, t=2, p=1. */
const ARGON2_OPTIONS = {
  algorithm: ARGON2ID_ALGORITHM,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * A real argon2id hash of a value nobody knows, verified against on unknown
 * emails so login costs the same whether the account exists or not — closes
 * the timing side-channel that otherwise turns /auth/login into a user
 * enumeration oracle.
 *
 * GENUINELY GENERATED, not fabricated: produced once via `@node-rs/argon2`'s
 * `hash()` with the EXACT `ARGON2_OPTIONS` above, then round-trip verified —
 * `verify(DUMMY_HASH, "<anything>")` resolves to `false` (never throws), and
 * `verify(DUMMY_HASH, "<the original dummy password>")` resolves to `true`.
 * A malformed PHC string here would make `verify()` throw instead of
 * returning `false`, turning the anti-enumeration path into a 500 — flagged
 * as an explicit risk by design.md and tasks.md.
 */
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$3anNblhSOJ4FBisxVSH7dQ$+RdCLzeZX3zpu9utLb2VGIksVyXpGju/no8XshcXSjM";

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthTokenResponse> {
    const passwordHash = await hash(dto.password, ARGON2_OPTIONS);
    try {
      // One transaction: an org with no owner, or an owner with no org, are
      // both unreachable states.
      const { user, organization } = await this.usersRepository.createOrganizationWithOwner({
        organizationName: dto.organizationName,
        email: dto.email,
        passwordHash,
      });
      return this.issueToken(user.id, organization.id);
    } catch (error) {
      // Unique-email violation (23505) -> 409 Conflict, not a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictException("Email already registered");
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthTokenResponse> {
    const credentials = await this.usersRepository.findCredentialsByEmail(dto.email);
    if (!credentials) {
      await verify(DUMMY_HASH, dto.password);
      throw new UnauthorizedException("Invalid credentials");
    }
    if (!(await verify(credentials.passwordHash, dto.password))) {
      // Same generic message for wrong-email and wrong-password: never reveal
      // which half failed.
      throw new UnauthorizedException("Invalid credentials");
    }
    return this.issueToken(credentials.id, credentials.organizationId);
  }

  private async issueToken(userId: string, organizationId: string): Promise<AuthTokenResponse> {
    const payload: JwtPayload = { sub: userId, organizationId };
    return { accessToken: await this.jwtService.signAsync(payload), tokenType: "Bearer" };
  }
}
