import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { hash } from "@node-rs/argon2";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { AuthService } from "./auth.service.js";
import { UsersRepository } from "./users.repository.js";

describe("AuthService", () => {
  let service: AuthService;
  let usersRepository: { createOrganizationWithOwner: AnyMock; findCredentialsByEmail: AnyMock };
  let jwtService: { signAsync: AnyMock };

  beforeEach(async () => {
    usersRepository = {
      createOrganizationWithOwner: mockFn(),
      findCredentialsByEmail: mockFn(),
    };
    jwtService = { signAsync: mockFn().mockResolvedValue("signed.jwt.token") };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe("register", () => {
    it("hashes the password (never stores/forwards the plaintext) and returns an AuthTokenResponse", async () => {
      usersRepository.createOrganizationWithOwner.mockResolvedValue({
        organization: { id: "org-1" },
        user: { id: "user-1", organizationId: "org-1" },
      });

      const result = await service.register({
        email: "owner@example.com",
        password: "a-very-strong-password",
        organizationName: "Acme Inc",
      });

      expect(usersRepository.createOrganizationWithOwner).toHaveBeenCalledTimes(1);
      const [callArg] = usersRepository.createOrganizationWithOwner.mock.calls[0] as [
        { organizationName: string; email: string; passwordHash: string },
      ];
      expect(callArg.organizationName).toBe("Acme Inc");
      expect(callArg.email).toBe("owner@example.com");
      expect(callArg.passwordHash).not.toBe("a-very-strong-password");
      expect(callArg.passwordHash.startsWith("$argon2id$")).toBe(true);

      expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: "user-1", organizationId: "org-1" });
      expect(result).toEqual({ accessToken: "signed.jwt.token", tokenType: "Bearer" });
      // No user object anywhere in the response — structurally cannot leak passwordHash.
      expect(result).not.toHaveProperty("user");
      expect(JSON.stringify(result)).not.toMatch(/passwordHash|password_hash/);
    });

    it("maps a duplicate-email (23505) unique violation to ConflictException (409), not a 500", async () => {
      usersRepository.createOrganizationWithOwner.mockRejectedValue({ code: "23505" });

      await expect(
        service.register({
          email: "dup@example.com",
          password: "a-very-strong-password",
          organizationName: "Acme Inc",
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("rethrows non-unique-violation errors unchanged", async () => {
      const boom = new Error("connection lost");
      usersRepository.createOrganizationWithOwner.mockRejectedValue(boom);

      await expect(
        service.register({
          email: "owner@example.com",
          password: "a-very-strong-password",
          organizationName: "Acme Inc",
        }),
      ).rejects.toBe(boom);
    });
  });

  describe("login", () => {
    it("returns a token for valid credentials", async () => {
      const passwordHash = await hash("correct-horse-battery-staple");
      usersRepository.findCredentialsByEmail.mockResolvedValue({
        id: "user-1",
        organizationId: "org-1",
        passwordHash,
      });

      const result = await service.login({ email: "owner@example.com", password: "correct-horse-battery-staple" });

      expect(result).toEqual({ accessToken: "signed.jwt.token", tokenType: "Bearer" });
      expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: "user-1", organizationId: "org-1" });
    });

    it("rejects a wrong password with a generic 401, hitting the real verify() path (never throws)", async () => {
      const passwordHash = await hash("correct-horse-battery-staple");
      usersRepository.findCredentialsByEmail.mockResolvedValue({
        id: "user-1",
        organizationId: "org-1",
        passwordHash,
      });

      await expect(service.login({ email: "owner@example.com", password: "totally-wrong" })).rejects.toMatchObject({
        message: "Invalid credentials",
      });
      await expect(
        service.login({ email: "owner@example.com", password: "totally-wrong" }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("rejects an unknown email with the SAME generic 401 message, hitting the DUMMY_HASH anti-enumeration path (never throws/500s)", async () => {
      usersRepository.findCredentialsByEmail.mockResolvedValue(null);

      await expect(
        service.login({ email: "nobody@example.com", password: "anything-at-all" }),
      ).rejects.toMatchObject({ message: "Invalid credentials" });
      await expect(
        service.login({ email: "nobody@example.com", password: "anything-at-all" }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("unknown-email and wrong-password branches produce byte-identical error messages (no enumeration leak)", async () => {
      usersRepository.findCredentialsByEmail.mockResolvedValueOnce(null);
      let unknownEmailMessage: unknown;
      try {
        await service.login({ email: "nobody@example.com", password: "x" });
      } catch (error) {
        unknownEmailMessage = (error as Error).message;
      }

      const passwordHash = await hash("real-password");
      usersRepository.findCredentialsByEmail.mockResolvedValueOnce({
        id: "user-1",
        organizationId: "org-1",
        passwordHash,
      });
      let wrongPasswordMessage: unknown;
      try {
        await service.login({ email: "owner@example.com", password: "not-the-real-password" });
      } catch (error) {
        wrongPasswordMessage = (error as Error).message;
      }

      expect(unknownEmailMessage).toBe(wrongPasswordMessage);
      expect(unknownEmailMessage).toBe("Invalid credentials");
    });
  });
});
