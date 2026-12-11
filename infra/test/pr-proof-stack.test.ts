import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, it } from "vitest";
import { PrProofStack } from "../lib/pr-proof-stack.js";

// Synthesize against a stub Lambda bundle so these tests don't depend on
// `pnpm build` having produced api/dist first (CI runs unit tests before build).
const stubApiDistPath = mkdtempSync(path.join(tmpdir(), "pr-proof-api-dist-"));
writeFileSync(path.join(stubApiDistPath, "lambda.js"), "exports.handler = async () => ({});\n");

describe("PrProofStack", () => {
  it("provisions free-tier serverless API, DynamoDB table, S3 bucket, and CloudFront distribution", () => {
    const app = new cdk.App();
    const stack = new PrProofStack(app, "TestPrProofStack", {
      deployDashboardAssets: false,
      apiDistPath: stubApiDistPath,
    });
    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::DynamoDB::Table", {
      BillingMode: "PAY_PER_REQUEST",
      KeySchema: [
        { AttributeName: "PK", KeyType: "HASH" },
        { AttributeName: "SK", KeyType: "RANGE" },
      ],
    });

    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs24.x",
      Architectures: ["arm64"],
      MemorySize: 256,
      Handler: "lambda.handler",
    });

    template.resourceCountIs("AWS::ApiGatewayV2::Api", 1);
    template.resourceCountIs("AWS::ApiGatewayV2::Route", 5);

    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });

    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        DefaultRootObject: "index.html",
        PriceClass: "PriceClass_100",
      }),
    });

    template.hasParameter("ApiKey", {
      NoEcho: true,
    });
  });

  it("configures ACM certificate and Route 53 alias records when customDomainName is provided", () => {
    const app = new cdk.App();
    const stack = new PrProofStack(app, "CustomDomainStack", {
      customDomainName: "proof.florinandreas.com",
      hostedZoneId: "Z1234567890ABC",
      hostedZoneName: "florinandreas.com",
      deployDashboardAssets: false,
      apiDistPath: stubApiDistPath,
    });
    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::CertificateManager::Certificate", {
      DomainName: "proof.florinandreas.com",
      ValidationMethod: "DNS",
    });

    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        Aliases: ["proof.florinandreas.com"],
      }),
    });

    template.resourceCountIs("AWS::Route53::RecordSet", 2);
  });
});
