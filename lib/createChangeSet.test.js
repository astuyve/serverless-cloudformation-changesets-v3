'use strict'

const AwsProvider = require('serverless/lib/plugins/aws/provider')
const { CloudFormationClient } = require('@aws-sdk/client-cloudformation')
const { createChangeSet } = require('./createChangeSet')
const expect = require('chai').expect
const Serverless = require('serverless/lib/serverless')
const ServerlessCloudFormationChangeSets = require('../index')
const sinon = require('sinon')

describe('updateStack', () => {
  let serverless
  let serverlessChangeSets

  beforeEach(() => {
    const options = {
      stage: 'dev',
      region: 'us-east-1',
      param: ['changeset=test']
    }

    serverless = new Serverless({commands: [], options})
    serverless.config.servicePath = 'foo'
    serverless.setProvider('aws', new AwsProvider(serverless))

    serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, options)
    serverless.service.service = `service-${(new Date()).getTime().toString()}`
    serverlessChangeSets.bucketName = 'deployment-bucket'
    serverlessChangeSets.serverless.service.package.artifactDirectoryName = 'somedir'
    serverlessChangeSets.serverless.cli = new serverless.classes.CLI()
  })

  describe('#createChangeSet() with provider.request', () => {
    let createChangeSetStub

    beforeEach(() => {
      serverlessChangeSets.provider.getAwsSdkV3Config = undefined
      createChangeSetStub = sinon
        .stub(serverlessChangeSets.provider, 'request').resolves()
    })

    afterEach(() => {
      createChangeSetStub.restore()
    })

    it('should create the CF ChangeSet', () => createChangeSet.bind(serverlessChangeSets)()
      .then(() => {
        sinon.assert.calledOnce(createChangeSetStub)
        sinon.assert.calledWithExactly(createChangeSetStub,
          'CloudFormation',
          'createChangeSet',
          {
            StackName: serverlessChangeSets.provider.naming.getStackName(),
            ChangeSetName: 'test',
            Capabilities: [
              'CAPABILITY_IAM',
              'CAPABILITY_NAMED_IAM'
            ],
            ChangeSetType: 'UPDATE',
            Parameters: [],
            TemplateURL: 'https://s3.amazonaws.com/deployment-bucket/somedir/compiled-cloudformation-template.json',
            Tags: [{ Key: 'STAGE', Value: 'dev' }]
          },
          'dev',
          'us-east-1'
        )
      })
    )

    it('should generate ChangeSet name if it\'s not provided', () => {
      const fakeTimer = sinon.useFakeTimers(1510926650275)
      const stackName = serverlessChangeSets.provider.naming.getStackName()
      serverlessChangeSets.options.changeSetName = undefined

      return createChangeSet.bind(serverlessChangeSets)()
        .then(() => {
          sinon.assert.calledWithExactly(createChangeSetStub,
            'CloudFormation',
            'createChangeSet',
            {
              StackName: stackName,
              ChangeSetName: `${stackName}-1510926650275`,
              Capabilities: [
                'CAPABILITY_IAM',
                'CAPABILITY_NAMED_IAM'
              ],
              ChangeSetType: 'UPDATE',
              Parameters: [],
              TemplateURL: 'https://s3.amazonaws.com/deployment-bucket/somedir/compiled-cloudformation-template.json',
              Tags: [{ Key: 'STAGE', Value: 'dev' }]
            },
            'dev',
            'us-east-1'
          )
          fakeTimer.restore()
        })
    })

    it('should include custom stack tags and CF service role', () => {
      serverlessChangeSets.serverless.service.provider.stackTags = { STAGE: 'overridden', tag1: 'value1' }
      serverlessChangeSets.serverless.service.provider.cfnRole = 'arn:aws:iam::123456789012:role/myrole'

      return createChangeSet.bind(serverlessChangeSets)().then(() => {
        expect(createChangeSetStub.args[0][2].Tags)
          .to.deep.equal([
            { Key: 'STAGE', Value: 'overridden' },
            { Key: 'tag1', Value: 'value1' }
          ])
        expect(createChangeSetStub.args[0][2].RoleARN).to.equal('arn:aws:iam::123456789012:role/myrole')
      })
    })

    it('should use provider.iam.deploymentRole as the CF service role', () => {
      serverlessChangeSets.serverless.service.provider.iam = { deploymentRole: 'arn:aws:iam::123456789012:role/deployrole' }
      serverlessChangeSets.serverless.service.provider.cfnRole = 'arn:aws:iam::123456789012:role/myrole'

      return createChangeSet.bind(serverlessChangeSets)().then(() => {
        expect(createChangeSetStub.args[0][2].RoleARN).to.equal('arn:aws:iam::123456789012:role/deployrole')
      })
    })

    it('should create the CF empty stack if it does not exist', () => {
      const stackName = serverlessChangeSets.provider.naming.getStackName()
      createChangeSetStub.onCall(0).rejects(new Error(`Stack [${stackName}] does not exist`))

      return createChangeSet.bind(serverlessChangeSets)()
        .then(() => {
          sinon.assert.calledTwice(createChangeSetStub)
          sinon.assert.calledWithExactly(createChangeSetStub,
            'CloudFormation',
            'createChangeSet',
            {
              StackName: stackName,
              ChangeSetName: 'test',
              Capabilities: [
                'CAPABILITY_IAM',
                'CAPABILITY_NAMED_IAM'
              ],
              ChangeSetType: 'CREATE',
              Parameters: [],
              TemplateURL: 'https://s3.amazonaws.com/deployment-bucket/somedir/compiled-cloudformation-template.json',
              Tags: [{ Key: 'STAGE', Value: 'dev' }]
            },
            'dev',
            'us-east-1'
          )
        })
    })
  })

  describe('#createChangeSet() with AWS SDK v3', () => {
    let sendStub

    beforeEach(() => {
      serverlessChangeSets.provider.getAwsSdkV3Config = sinon.stub().resolves({ region: 'us-east-1' })
      sinon.stub(serverlessChangeSets.provider, 'request').rejects(new Error('provider.request must not be used'))
      sendStub = sinon.stub(CloudFormationClient.prototype, 'send').resolves()
    })

    afterEach(() => {
      serverlessChangeSets.provider.request.restore()
      sendStub.restore()
    })

    it('should create the CF ChangeSet through the SDK v3 client', () => createChangeSet.bind(serverlessChangeSets)()
      .then(() => {
        sinon.assert.calledOnce(sendStub)
        expect(sendStub.args[0][0].input).to.deep.equal({
          StackName: serverlessChangeSets.provider.naming.getStackName(),
          ChangeSetName: 'test',
          Capabilities: [
            'CAPABILITY_IAM',
            'CAPABILITY_NAMED_IAM'
          ],
          ChangeSetType: 'UPDATE',
          Parameters: [],
          TemplateURL: 'https://s3.amazonaws.com/deployment-bucket/somedir/compiled-cloudformation-template.json',
          Tags: [{ Key: 'STAGE', Value: 'dev' }]
        })
      })
    )

    it('should create the CF empty stack if it does not exist', () => {
      const stackName = serverlessChangeSets.provider.naming.getStackName()
      sendStub.onCall(0).rejects(new Error(`Stack [${stackName}] does not exist`))

      return createChangeSet.bind(serverlessChangeSets)()
        .then(() => {
          sinon.assert.calledTwice(sendStub)
          expect(sendStub.args[1][0].input.ChangeSetType).to.equal('CREATE')
        })
    })
  })
})
