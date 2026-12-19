import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { StorageService } from '@/common/storage/storage.service';
import { AuthModule } from '../auth/auth.module';
import { IntelligenceModule } from '../intelligence/intelligence.module';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule, AuthModule, IntelligenceModule],
  controllers: [HealthController],
  providers: [StorageService],
})
export class HealthModule {}
