import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '@/common/decorators/public.decorator';
import { AIToolRegistryService } from './ai-tool-registry.service';
import { InternalExecuteToolDto } from './dto/intelligence-query.dto';
import {
  InternalToolExecutionGuard,
  type InternalToolRequest,
} from './guards/internal-tool-execution.guard';

@ApiExcludeController()
@Public()
@SkipThrottle()
@UseGuards(InternalToolExecutionGuard)
@Controller({ path: 'intelligence/internal/tools', version: '1' })
export class InternalIntelligenceController {
  constructor(private readonly toolRegistry: AIToolRegistryService) {}

  @Post('execute')
  @HttpCode(HttpStatus.OK)
  async executeTool(
    @Body() body: InternalExecuteToolDto,
    @Req() request: InternalToolRequest,
  ) {
    return this.toolRegistry.executeTool({
      actor: request.actor!,
      toolName: body.tool,
      rawArguments: body.arguments,
      requestId: request.executionRequestId ?? 'internal-tool',
    });
  }
}
