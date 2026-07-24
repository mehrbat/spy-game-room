#!/usr/bin/env node
import { App } from 'aws-cdk-lib';
import { SpyGameStack } from '../lib/spy-game-stack.js';

const app = new App();
new SpyGameStack(app, 'SpyGameStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region:
      process.env.CDK_DEFAULT_REGION ?? process.env.AWS_REGION ?? 'ap-southeast-2',
  },
});
