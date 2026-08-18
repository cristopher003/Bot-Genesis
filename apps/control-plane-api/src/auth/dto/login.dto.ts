import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength } from "class-validator";

export class LoginDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  // NO @MinLength here: a length rule on login would leak the policy and
  // reject legacy credentials with a 400 instead of a 401.
  @IsString()
  @MaxLength(128)
  password!: string;
}
