import { Controller, Get, Post, Patch, Body, Param, ParseUUIDPipe, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { LearningService } from './learning.service';
import { CreateLearningResourceDto } from './dto/learning.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { assertCampusAccess } from '../common/authz/campus-access';

const ApprovalBodySchema = z.object({ approved: z.boolean() });

@ApiTags('Academic Hub & Learning Resources')
@Controller('learning')
export class LearningController {
  constructor(private readonly learningService: LearningService) {}

  @Get('resources')
  @ApiOperation({ summary: 'List and filter academic course materials and past exams' })
  getResources(
    @Query('campusId') campusId?: string,
    @Query('department') department?: string,
    @Query('courseCode') courseCode?: string,
    @Query('resourceType') resourceType?: string,
  ) {
    return this.learningService.getResources(campusId, department, courseCode, resourceType);
  }

  @Get('resources/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List materials uploaded by me' })
  getMyResources(@Request() req: any) {
    return this.learningService.getMyResources(req.user.id);
  }

  // Must be declared before `resources/:id` so it is not parsed as an id.
  @Get('resources/pending')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('campus_admin', 'campus_moderator')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List uploaded materials awaiting approval (admin / moderator)' })
  getPendingResources(@Query('campusId') campusId?: string) {
    return this.learningService.getPendingResources(campusId);
  }

  @Get('resources/:id')
  @ApiOperation({ summary: 'Get details of an academic material' })
  getResourceById(@Param('id') id: string) {
    return this.learningService.getResourceById(id);
  }

  @Post('resources')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload / share a study note, exam paper, or lab manual' })
  createResource(@Request() req: any, @Body() dto: CreateLearningResourceDto) {
    assertCampusAccess(req.user, dto.campusId);
    return this.learningService.createResource(req.user.id, dto);
  }

  @Post('resources/:id/download')
  @ApiOperation({ summary: 'Record download counter and return resource download file URL' })
  recordDownload(@Param('id') id: string) {
    return this.learningService.recordDownload(id);
  }

  @Patch('resources/:id/approval')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('campus_admin', 'campus_moderator')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve or reject an uploaded resource (admin / moderator)' })
  setApproval(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ApprovalBodySchema)) body: { approved: boolean },
  ) {
    return this.learningService.setApproval(id, body.approved, user.id);
  }
}
