// Publishes the full results of a finished session to Pub/Sub. The report
// function (function/index.js) turns each message into a CSV file in Cloud Storage.
const { PubSub } = require('@google-cloud/pubsub');
const log = require('./log');

const topicName = process.env.PUBSUB_TOPIC;
const topic = topicName ? new PubSub().topic(topicName) : null;

async function publishSessionFinished(results) {
  if (!topic) return log.info('pubsub_skipped', { reason: 'PUBSUB_TOPIC not set' });
  const messageId = await topic.publishMessage({ json: results });
  log.info('session_results_published', { joinCode: results.session.join_code, messageId });
}

module.exports = { publishSessionFinished };
