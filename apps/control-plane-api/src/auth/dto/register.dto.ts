import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class RegisterDto {
  // Transform runs BEFORE validation, so both register and login normalise
  // through one choke point — this is the case-insensitivity mechanism that
  // makes the plain `unique(email)` constraint correct.
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(12)
  // Bounded so an absurd payload can't be turned into a hashing DoS.
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  organizationName!: string;
}
