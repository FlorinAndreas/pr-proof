import { existsSync } from "node:fs";
import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as apigwv2Integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";

export interface PrProofStackProps extends cdk.StackProps {
  /** Optional custom domain for the CloudFront dashboard (e.g. proof.florinandreas.com). */
  customDomainName?: string;
  /** Route 53 hosted zone ID (required for automatic DNS validation and A/AAAA alias records). */
  hostedZoneId?: string;
  /** Route 53 hosted zone apex name (e.g. florinandreas.com). */
  hostedZoneName?: string;
  /** Optional pre-existing ACM certificate ARN in us-east-1 for CloudFront. */
  certificateArn?: string;
  /** Override path to bundled Lambda output directory (defaults to ../api/dist). */
  apiDistPath?: string;
  /** Override path to built Vite dashboard assets (defaults to ../dashboard/dist). */
  dashboardDistPath?: string;
  /** When true and dashboardDistPath exists, uploads assets to S3 and invalidates CloudFront. */
  deployDashboardAssets?: boolean;
}

export class PrProofStack extends cdk.Stack {
  public readonly reportsTable: dynamodb.Table;
  public readonly apiFunction: lambda.Function;
  public readonly httpApi: apigwv2.HttpApi;
  public readonly dashboardBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: PrProofStackProps = {}) {
    super(scope, id, props);

    const apiKeyParam = new cdk.CfnParameter(this, "ApiKey", {
      type: "String",
      noEcho: true,
      minLength: 16,
      description:
        "Shared secret API key sent via x-api-key header when GitHub Actions POST reports to /reports.",
    });

    this.reportsTable = new dynamodb.Table(this, "ReportsTable", {
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const apiDistPath =
      props.apiDistPath ?? path.resolve(__dirname, "../../api/dist");

    const allowedOrigin = props.customDomainName
      ? `https://${props.customDomainName}`
      : "*";

    const apiLogGroup = new logs.LogGroup(this, "ApiFunctionLogs", {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.apiFunction = new lambda.Function(this, "ApiFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: "lambda.handler",
      code: lambda.Code.fromAsset(apiDistPath),
      memorySize: 256,
      timeout: cdk.Duration.seconds(15),
      logGroup: apiLogGroup,
      environment: {
        REPORTS_TABLE_NAME: this.reportsTable.tableName,
        PR_PROOF_API_KEY: apiKeyParam.valueAsString,
        ALLOWED_ORIGIN: allowedOrigin,
        STORE_MODE: "dynamodb",
      },
    });

    this.reportsTable.grantReadWriteData(this.apiFunction);

    this.httpApi = new apigwv2.HttpApi(this, "HttpApi", {
      apiName: "pr-proof-api",
      description: "pr-proof verification report ingestion and query API",
      corsPreflight: {
        allowOrigins: [allowedOrigin],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ["content-type", "x-api-key", "authorization"],
        maxAge: cdk.Duration.hours(1),
      },
    });

    const defaultStage = this.httpApi.defaultStage?.node
      .defaultChild as apigwv2.CfnStage | undefined;
    if (defaultStage) {
      defaultStage.defaultRouteSettings = {
        throttlingBurstLimit: 50,
        throttlingRateLimit: 25,
      };
    }

    const lambdaIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      "ApiLambdaIntegration",
      this.apiFunction,
    );

    const routes: Array<{ path: string; methods: apigwv2.HttpMethod[] }> = [
      { path: "/health", methods: [apigwv2.HttpMethod.GET] },
      { path: "/reports", methods: [apigwv2.HttpMethod.POST] },
      { path: "/repos", methods: [apigwv2.HttpMethod.GET] },
      {
        path: "/repos/{owner}/{repo}/reports",
        methods: [apigwv2.HttpMethod.GET],
      },
      {
        path: "/repos/{owner}/{repo}/reports/{reportId}",
        methods: [apigwv2.HttpMethod.GET],
      },
    ];

    for (const route of routes) {
      this.httpApi.addRoutes({
        path: route.path,
        methods: route.methods,
        integration: lambdaIntegration,
      });
    }

    this.dashboardBucket = new s3.Bucket(this, "DashboardBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    let hostedZone: route53.IHostedZone | undefined;
    let certificate: acm.ICertificate | undefined;

    if (props.customDomainName) {
      if (props.hostedZoneId && props.hostedZoneName) {
        hostedZone = route53.HostedZone.fromHostedZoneAttributes(
          this,
          "HostedZone",
          {
            hostedZoneId: props.hostedZoneId,
            zoneName: props.hostedZoneName,
          },
        );
      }

      if (props.certificateArn) {
        certificate = acm.Certificate.fromCertificateArn(
          this,
          "DashboardCertificate",
          props.certificateArn,
        );
      } else if (hostedZone) {
        certificate = new acm.Certificate(this, "DashboardCertificate", {
          domainName: props.customDomainName,
          validation: acm.CertificateValidation.fromDns(hostedZone),
        });
      } else {
        throw new Error(
          "When customDomainName is set, provide either certificateArn or both hostedZoneId and hostedZoneName.",
        );
      }
    }

    this.distribution = new cloudfront.Distribution(
      this,
      "DashboardDistribution",
      {
        comment: "pr-proof verification dashboard",
        defaultRootObject: "index.html",
        priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
        domainNames: props.customDomainName ? [props.customDomainName] : undefined,
        certificate,
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(
            this.dashboardBucket,
          ),
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          compress: true,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        errorResponses: [
          {
            httpStatus: 403,
            responseHttpStatus: 200,
            responsePagePath: "/index.html",
            ttl: cdk.Duration.seconds(0),
          },
          {
            httpStatus: 404,
            responseHttpStatus: 200,
            responsePagePath: "/index.html",
            ttl: cdk.Duration.seconds(0),
          },
        ],
      },
    );

    if (props.customDomainName && hostedZone) {
      const recordName = props.customDomainName.endsWith(
        `.${props.hostedZoneName}`,
      )
        ? props.customDomainName.slice(
            0,
            -(props.hostedZoneName!.length + 1),
          )
        : props.customDomainName;

      new route53.ARecord(this, "DashboardAliasRecord", {
        zone: hostedZone,
        recordName,
        target: route53.RecordTarget.fromAlias(
          new targets.CloudFrontTarget(this.distribution),
        ),
      });

      new route53.AaaaRecord(this, "DashboardAaaaAliasRecord", {
        zone: hostedZone,
        recordName,
        target: route53.RecordTarget.fromAlias(
          new targets.CloudFrontTarget(this.distribution),
        ),
      });
    }

    const dashboardDistPath =
      props.dashboardDistPath ?? path.resolve(__dirname, "../../dashboard/dist");

    if (props.deployDashboardAssets !== false && existsSync(dashboardDistPath)) {
      new s3deploy.BucketDeployment(this, "DeployDashboardAssets", {
        sources: [s3deploy.Source.asset(dashboardDistPath)],
        destinationBucket: this.dashboardBucket,
        distribution: this.distribution,
        distributionPaths: ["/index.html"],
      });
    }

    const dashboardUrl = props.customDomainName
      ? `https://${props.customDomainName}`
      : `https://${this.distribution.distributionDomainName}`;

    new cdk.CfnOutput(this, "ApiUrl", {
      value: this.httpApi.apiEndpoint,
      description: "Base URL for the pr-proof HTTP API",
    });

    new cdk.CfnOutput(this, "DashboardUrl", {
      value: dashboardUrl,
      description: "Public HTTPS URL for the pr-proof dashboard",
    });

    new cdk.CfnOutput(this, "CloudFrontDomainName", {
      value: this.distribution.distributionDomainName,
      description: "CloudFront distribution domain name",
    });

    new cdk.CfnOutput(this, "DistributionId", {
      value: this.distribution.distributionId,
      description: "CloudFront distribution ID for cache invalidation",
    });

    new cdk.CfnOutput(this, "DashboardBucketName", {
      value: this.dashboardBucket.bucketName,
      description: "S3 bucket hosting the static dashboard build",
    });

    new cdk.CfnOutput(this, "ReportsTableName", {
      value: this.reportsTable.tableName,
      description: "DynamoDB table storing PR verification reports",
    });
  }
}
