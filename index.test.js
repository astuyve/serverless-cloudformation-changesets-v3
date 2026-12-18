'use strict'

const _ = require('lodash')
const AwsProvider = require('serverless/lib/plugins/aws/provider')
const createChangeSet = require('./lib/createChangeSet')
const expect = require('chai').expect
const Serverless = require('serverless/lib/serverless')
const ServerlessCloudFormationChangeSets = require('./index')
const sinon = require('sinon')

describe('ServerlessCloudFormationChangeSets', () => {
  let serverless
  let serverlessChangeSets
  let options

  beforeEach(() => {
    options = {
      stage: 'dev',
      region: 'us-east-1',
      param: ['changeset=test']
    }
    serverless = new Serverless({commands: [], options})
    serverless.setProvider('aws', new AwsProvider(serverless))
    serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, options)
    serverlessChangeSets.serverless.service.provider.shouldNotDeploy = false
  })

  describe('#constructor()', () => {
    it('should set the serverless instance', () => {
      expect(serverlessChangeSets.serverless).to.equal(serverless)
    })

    it('should set options from CLI command', () => {
      expect(serverlessChangeSets.options).to.deep.equal({
        stage: 'dev',
        region: 'us-east-1',
        param: ['changeset=test'],
        requireChangeSet: true,
        changeSetName: 'test'
      })
    })

    it('should set options from YAML config file', () => {
      _.set(serverless, 'service.custom.cf-changesets.changeSetName', 'test')
      _.set(serverless, 'service.custom.cf-changesets.requireChangeSet', true)
      const serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, {
        stage: 'dev',
        region: 'us-east-1'
      })
      expect(serverlessChangeSets.options).to.deep.equal({
        stage: 'dev',
        region: 'us-east-1',
        requireChangeSet: true,
        changeSetName: 'test'
      })
    })

    it('should override requireChangeSet when calling from CLI', () => {
      _.set(serverless, 'service.custom.cf-changesets.changeSetName', 'test')
      _.set(serverless, 'service.custom.cf-changesets.requireChangeSet', false)
      const serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, {
        stage: 'dev',
        region: 'us-east-1',
        param: ['changeset=whatever']
      })
      expect(serverlessChangeSets.options).to.deep.equal({
        stage: 'dev',
        region: 'us-east-1',
        param: ['changeset=whatever'],
        requireChangeSet: true,
        changeSetName: 'whatever'
      })
    })

    it('should override changeSetName when calling from CLI', () => {
      _.set(serverless, 'service.custom.cf-changesets.changeSetName', 'test')
      const serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, {
        stage: 'dev',
        region: 'us-east-1',
        param: ['changeset=whatever']
      })
      expect(serverlessChangeSets.options).to.deep.equal({
        stage: 'dev',
        region: 'us-east-1',
        param: ['changeset=whatever'],
        requireChangeSet: true,
        changeSetName: 'whatever'
      })
    })

    it('should set the provider variable to an instance of AwsProvider', () =>
      expect(serverlessChangeSets.provider).to.be.instanceof(AwsProvider))

    it('should have hooks', () => expect(serverlessChangeSets.hooks).to.be.not.empty)

    it('should ignore unrelated params', () => {
      const serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, {
        stage: 'dev',
        region: 'us-east-1',
        param: ['foo=bar']
      })
      expect(serverlessChangeSets.options.requireChangeSet).to.be.undefined
      expect(serverlessChangeSets.hooks).to.be.undefined
    })

    it('should have no hooks if changset options are not defined', () => {
      const options = {
        stage: 'dev',
        region: 'us-east-1'
      }
      const serverlessChangeSets = new ServerlessCloudFormationChangeSets(serverless, options)
      expect(serverlessChangeSets.hooks).to.be.undefined
    })
  })

  describe('hooks', () => {
    let getBucketNameStub

    beforeEach(() => {
      getBucketNameStub = sinon
        .stub(serverlessChangeSets.provider, 'getServerlessDeploymentBucketName').resolves('deployment-bucket')
      sinon.stub(createChangeSet, 'createChangeSet').resolves()
    })

    afterEach(() => {
      getBucketNameStub.restore()
      createChangeSet.createChangeSet.restore()
    })

    it('should load deployment bucket name', () =>
      serverlessChangeSets.hooks['aws:deploy:deploy:updateStack']().then(() => {
        sinon.assert.calledOnce(getBucketNameStub)
        expect(serverlessChangeSets.bucketName).to.equal('deployment-bucket')
      })
    )

    it('should call createChangeSet', () =>
      serverlessChangeSets.hooks['aws:deploy:deploy:updateStack']().then(() => {
        sinon.assert.calledOnce(createChangeSet.createChangeSet)
        sinon.assert.calledOn(createChangeSet.createChangeSet, serverlessChangeSets)
        sinon.assert.callOrder(getBucketNameStub, createChangeSet.createChangeSet)
      })
    )

    it('should prevent regular deployment', () => {
      serverlessChangeSets.hooks['before:aws:deploy:deploy:updateStack']()
      expect(serverlessChangeSets.serverless.service.provider.shouldNotDeploy).to.equal(true)
    })

    it('should restore shouldNotDeploy flag', () => {
      serverlessChangeSets.hooks['before:aws:deploy:deploy:updateStack']()
      serverlessChangeSets.hooks['after:aws:deploy:deploy:updateStack']()
      expect(serverlessChangeSets.serverless.service.provider.shouldNotDeploy).to.equal(false)
    })
  })
})
