import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  CfnOutput,
  CfnParameter,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export class SpyGameStack extends Stack {
  public constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);
    const sourceRoot = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../apps/api/src',
    );
    const appBaseUrl = new CfnParameter(this, 'AppBaseUrl', {
      type: 'String',
      description:
        'The public base URL for the web client, used when generating shareable room links.',
    });
    const websocketTokenSecret = new CfnParameter(
      this,
      'WebsocketTokenSecret',
      {
        type: 'String',
        noEcho: true,
        minLength: 32,
        description:
          'A long random secret used to sign short-lived WebSocket authentication tokens.',
      },
    );

    const table = new dynamodb.Table(this, 'RoomsTable', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttlEpoch',
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const logRetention = logs.RetentionDays.ONE_WEEK;
    const httpHandler = new nodejs.NodejsFunction(this, 'HttpHandler', {
      entry: path.join(sourceRoot, 'handlers/http.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      memorySize: 512,
      timeout: Duration.seconds(15),
      logRetention,
      bundling: {
        format: nodejs.OutputFormat.ESM,
        target: 'node20',
      },
      environment: {
        APP_BASE_URL: appBaseUrl.valueAsString,
        REPOSITORY_DRIVER: 'dynamodb',
        TABLE_NAME: table.tableName,
        WEBSOCKET_TOKEN_SECRET: websocketTokenSecret.valueAsString,
      },
    });

    const websocketHandler = new nodejs.NodejsFunction(
      this,
      'WebsocketHandler',
      {
        entry: path.join(sourceRoot, 'handlers/websocket.ts'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_20_X,
        memorySize: 512,
        timeout: Duration.seconds(15),
        logRetention,
        bundling: {
          format: nodejs.OutputFormat.ESM,
          target: 'node20',
        },
        environment: {
          APP_BASE_URL: appBaseUrl.valueAsString,
          REPOSITORY_DRIVER: 'dynamodb',
          TABLE_NAME: table.tableName,
          WEBSOCKET_TOKEN_SECRET: websocketTokenSecret.valueAsString,
        },
      },
    );

    table.grantReadWriteData(httpHandler);
    table.grantReadWriteData(websocketHandler);
    httpHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['execute-api:ManageConnections'],
        resources: ['*'],
      }),
    );
    websocketHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['execute-api:ManageConnections'],
        resources: ['*'],
      }),
    );

    const httpApi = new apigwv2.CfnApi(this, 'HttpApi', {
      name: 'spy-game-http-api',
      protocolType: 'HTTP',
      corsConfiguration: {
        allowCredentials: false,
        allowHeaders: ['content-type', 'authorization', 'x-player-id'],
        allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
        allowOrigins: ['*'],
      },
    });

    const httpIntegration = new apigwv2.CfnIntegration(
      this,
      'HttpIntegration',
      {
        apiId: httpApi.ref,
        integrationType: 'AWS_PROXY',
        integrationUri: `arn:aws:apigateway:${this.region}:lambda:path/2015-03-31/functions/${httpHandler.functionArn}/invocations`,
        payloadFormatVersion: '2.0',
      },
    );

    const httpRoutes = [
      'POST /rooms',
      'GET /rooms/{roomId}/public',
      'POST /rooms/{roomId}/players',
      'GET /rooms/{roomId}/state',
      'GET /rooms/{roomId}/me',
      'PATCH /rooms/{roomId}/settings',
      'POST /rooms/{roomId}/start',
      'POST /rooms/{roomId}/players/{playerId}/check',
      'POST /rooms/{roomId}/end',
      'POST /rooms/{roomId}/restart',
      'POST /rooms/{roomId}/close',
      'POST /rooms/{roomId}/websocket-token',
      'POST /rooms/{roomId}/leave',
    ];
    httpRoutes.forEach((routeKey, index) => {
      new apigwv2.CfnRoute(this, `HttpRoute${index}`, {
        apiId: httpApi.ref,
        routeKey,
        target: `integrations/${httpIntegration.ref}`,
      });
    });

    new apigwv2.CfnStage(this, 'HttpStage', {
      apiId: httpApi.ref,
      stageName: '$default',
      autoDeploy: true,
    });

    httpHandler.addPermission('InvokeByHttpApi', {
      principal: new iam.ServicePrincipal('apigateway.amazonaws.com'),
      sourceArn: `arn:aws:execute-api:${this.region}:${this.account}:${httpApi.ref}/*/*/*`,
    });

    const websocketApi = new apigwv2.CfnApi(this, 'WebsocketApi', {
      name: 'spy-game-websocket-api',
      protocolType: 'WEBSOCKET',
      routeSelectionExpression: '$request.body.action',
    });

    const websocketIntegration = new apigwv2.CfnIntegration(
      this,
      'WebsocketIntegration',
      {
        apiId: websocketApi.ref,
        integrationType: 'AWS_PROXY',
        integrationUri: `arn:aws:apigateway:${this.region}:lambda:path/2015-03-31/functions/${websocketHandler.functionArn}/invocations`,
      },
    );

    ['$connect', '$disconnect', '$default'].forEach((routeKey, index) => {
      new apigwv2.CfnRoute(this, `WebsocketRoute${index}`, {
        apiId: websocketApi.ref,
        routeKey,
        authorizationType: 'NONE',
        target: `integrations/${websocketIntegration.ref}`,
      });
    });

    const websocketStage = new apigwv2.CfnStage(this, 'WebsocketStage', {
      apiId: websocketApi.ref,
      stageName: 'prod',
      autoDeploy: true,
      defaultRouteSettings: {
        dataTraceEnabled: false,
        detailedMetricsEnabled: true,
      },
    });

    websocketHandler.addEnvironment(
      'WEBSOCKET_API_ENDPOINT',
      `https://${websocketApi.ref}.execute-api.${this.region}.amazonaws.com/${websocketStage.stageName}`,
    );
    httpHandler.addEnvironment(
      'WEBSOCKET_API_ENDPOINT',
      `https://${websocketApi.ref}.execute-api.${this.region}.amazonaws.com/${websocketStage.stageName}`,
    );
    websocketHandler.addPermission('InvokeByWebsocketApi', {
      principal: new iam.ServicePrincipal('apigateway.amazonaws.com'),
      sourceArn: `arn:aws:execute-api:${this.region}:${this.account}:${websocketApi.ref}/*`,
    });

    new CfnOutput(this, 'HttpApiUrl', {
      value: `https://${httpApi.ref}.execute-api.${this.region}.amazonaws.com`,
    });
    new CfnOutput(this, 'WebsocketApiUrl', {
      value: `wss://${websocketApi.ref}.execute-api.${this.region}.amazonaws.com/${websocketStage.stageName}`,
    });
    new CfnOutput(this, 'RoomsTableName', { value: table.tableName });
  }
}
