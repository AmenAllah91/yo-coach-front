pipeline {
    agent any

    options {
        buildDiscarder(logRotator(daysToKeepStr: '10', numToKeepStr: '5', artifactNumToKeepStr: '1'))
        timeout(time: 1, unit: 'HOURS')
        disableConcurrentBuilds()
        skipStagesAfterUnstable()
    }

    environment {
        DOCKER_IMAGE = 'kamdigisdocker/yo-coach-front'
        IMAGE_TAG = 'integ'
        SERVICE_NAME = 'yo-coach-front'
        USER_CREDENTIALS= credentials('jenkins-docker')
        VPS_USER = credentials('integration-vps')
        VPS_IP = '37.59.125.138'
    }

    stages {
        stage('Build docker image') {
            steps {
                sh 'docker build -t $DOCKER_IMAGE:$IMAGE_TAG .'
            }
        }
        stage('Push docker image') {
            steps {
                sh "docker login -u ${USER_CREDENTIALS_USR} -p ${USER_CREDENTIALS_PSW} docker.io"
                sh 'docker push $DOCKER_IMAGE:$IMAGE_TAG'
            }
        }
        stage('Perform Service Update') {
            steps {
                sshCommand remote: [
                  name: 'remote-vm',
                  host: "${VPS_IP}",
                  user: "${VPS_USER_USR}",
                  password : "${VPS_USER_PSW}",
                  allowAnyHosts: true
                ], command: """
                  set -eu
                  cd workspace-integration/workspace-yocoach
                  # Keep the shared project and skip interpolation of backend secrets.
                  front_config=\$(python3 - '${SERVICE_NAME}' <<'PY'
import sys
import yaml

with open("docker-compose.yml", encoding="utf-8") as stream:
    config = yaml.safe_load(stream)
name = sys.argv[1]
service = config["services"][name]
networks = {key: config["networks"][key] for key in service["networks"]}
print(yaml.safe_dump({
    "version": config["version"],
    "services": {name: service},
    "networks": networks,
}))
PY
                  )
                  front_compose() {
                    echo "\$front_config" | sudo docker-compose -p workspace-yocoach -f - "\$@"
                  }
                  front_compose config --quiet
                  front_compose pull ${SERVICE_NAME}
                  front_compose up -d --no-deps --force-recreate ${SERVICE_NAME}
                """
            }
        }
    }
}
