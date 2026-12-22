pipeline {
  agent { docker { image 'node:22.18' } }
  stages {
    stage('Check') {
      steps {
        sh 'npm ci'
        sh 'npm run typecheck'
        sh 'npm test'
      }
    }
    stage('Build') {
      steps {
        sh 'npm run build'
        archiveArtifacts artifacts: 'dist/**', fingerprint: true
      }
    }
  }
}
