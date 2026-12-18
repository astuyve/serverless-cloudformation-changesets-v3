'use strict'

const createChangeSet = (plugin, stackName, changeSetName, changeSetType) => {
  const compiledTemplateFileName = 'compiled-cloudformation-template.json'
  const templateUrl = `https://s3.amazonaws.com/${plugin.bucketName}/${plugin.serverless.service.package.artifactDirectoryName}/${compiledTemplateFileName}`

  let stackTags = {}
  // Merge additional stack tags
  stackTags['STAGE'] = plugin.provider.getStage()
  if (typeof plugin.serverless.service.provider.stackTags === 'object') {
    stackTags = Object.assign(stackTags, plugin.serverless.service.provider.stackTags)
  }

  const Tags = Object.keys(stackTags).map((key) => ({
      Key: key,
      Value: stackTags[key]
    }))

  const params = {
    StackName: stackName,
    ChangeSetName: changeSetName,
    Capabilities: [
      'CAPABILITY_IAM',
      'CAPABILITY_NAMED_IAM'
    ],
    ChangeSetType: changeSetType,
    Parameters: [],
    TemplateURL: templateUrl,
    Tags
  }

  const provider = plugin.serverless.service.provider
  const roleArn = (provider.iam && provider.iam.deploymentRole) || provider.cfnRole
  if (roleArn) {
    params.RoleARN = roleArn
  }

  if (typeof plugin.provider.getAwsSdkV3Config === 'function') {
    const { CloudFormationClient, CreateChangeSetCommand } = require('@aws-sdk/client-cloudformation')
    return plugin.provider.getAwsSdkV3Config()
      .then((config) => new CloudFormationClient(config).send(new CreateChangeSetCommand(params)))
  }

  return plugin.provider
    .request(
      'CloudFormation',
      'createChangeSet',
      params,
      plugin.options.stage,
      plugin.options.region
    )
}

module.exports = {
  createChangeSet () {
    const stackName = this.provider.naming.getStackName()
    const changeSetName = this.options.changeSetName ? this.options.changeSetName : `${stackName}-${Date.now()}`

    this.serverless.cli.log(`Creating CloudFormation ChangeSet [${changeSetName}]...`)
    return createChangeSet(this, stackName, changeSetName, 'UPDATE')
      .catch(e => {
        if (e.message.indexOf('does not exist') > -1) {
          this.serverless.cli.log(`Stack [${stackName}] does not exist. Creating a new empty stack...`)
          return createChangeSet(this, stackName, changeSetName, 'CREATE')
        }
        console.log('ERROR IS', e)
        throw e
      })
  }
}
