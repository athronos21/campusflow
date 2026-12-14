import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { ZodSchema } from 'zod';

/**
 * Validates a request body against a Zod schema from `@campusflow/contracts`.
 *
 * The global `ValidationPipe` only understands class-validator DTO classes.
 * The contract "DTOs" are `z.infer` type aliases (no runtime metadata), so
 * without this pipe `@Body()` receives arbitrary JSON. Unknown keys are
 * stripped by Zod rather than rejected, so older clients that send extra
 * fields keep working.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown, _metadata: ArgumentMetadata) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const details = result.error.issues.map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join('.') : 'body';
        return `${path}: ${issue.message}`;
      });
      throw new BadRequestException({
        message: 'Validation failed',
        details,
      });
    }
    return result.data;
  }
}