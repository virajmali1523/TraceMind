import { Global, Module } from '@nestjs/common';
import { AuthorizationScopeService } from './authorization-scope.service';

@Global()
@Module({
  providers: [AuthorizationScopeService],
  exports: [AuthorizationScopeService],
})
export class AuthorizationScopeModule {}
