import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import type { AuthTokenResponse } from "@bot-genesis/shared-types";

import { AuthService } from "./auth.service.js";
import { LoginDto } from "./dto/login.dto.js";
import { RegisterDto } from "./dto/register.dto.js";
import { Public } from "./public.decorator.js";

/**
 * `@Public()` at the class level: `/auth/register` and `/auth/login` bypass
 * the global `JwtAuthGuard` (Phase 7) — you cannot authenticate with a token
 * you do not have yet.
 */
@Public()
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  register(@Body() dto: RegisterDto): Promise<AuthTokenResponse> {
    return this.authService.register(dto);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<AuthTokenResponse> {
    return this.authService.login(dto);
  }
}
