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
        IMAGE_TAG = 'prod'
        SERVICE_NAME = 'yo-coach-front'
        PROD_COMPOSE = 'yo-coach-front-compose.yml'
        USER_CREDENTIALS= credentials('jenkins-docker')
        VPS_USER = credentials('production-vps')
        VPS_IP = '51.178.55.238'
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
                          password: "${VPS_USER_PSW}",
                          allowAnyHosts: true
                        ], command: """
                          echo ${USER_CREDENTIALS_PSW} | docker login -u ${USER_CREDENTIALS_USR} --password-stdin
                          cd workspace-yocoach && docker compose -p workspace-yocoach -f ${PROD_COMPOSE} pull ${SERVICE_NAME} && docker compose -p workspace-yocoach -f ${PROD_COMPOSE} up -d --no-deps --force-recreate ${SERVICE_NAME} && docker exec nginx-v2 nginx -s reload
                        """
                    }
                }
    }
}
