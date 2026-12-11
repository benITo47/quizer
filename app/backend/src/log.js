// Structured logging. Cloud Run forwards each JSON line on stdout to Cloud Logging
// as jsonPayload, and the log-based metrics in infra/monitoring.tf filter on `event`.
function log(severity, event, fields = {}) {
  if (process.env.NODE_ENV === 'test') return;
  console.log(JSON.stringify({ severity, message: event, event, ...fields }));
}

module.exports = {
  info: (event, fields) => log('INFO', event, fields),
  warn: (event, fields) => log('WARNING', event, fields),
  error: (event, err, fields) => log('ERROR', event, { error: err?.message, stack: err?.stack, ...fields }),
};
