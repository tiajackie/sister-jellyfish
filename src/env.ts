import "@dotenvx/dotenvx/config";

const envVars = {
  APP_URL: process.env["APP_URL"] ?? "",
  ALLOWED_ORIGINS: process.env["ALLOWED_ORIGINS"] ?? "",
  SESSION_SECRET: process.env["SESSION_SECRET"] ?? "",
  SIGNUP_TOKEN_SECRET: process.env["SIGNUP_TOKEN_SECRET"] ?? "",
  ENCRYPTION_SECRET: process.env["ENCRYPTION_SECRET"] ?? "",
  CSRF_SECRET: process.env["CSRF_SECRET"] ?? "",
  NODE_ENV: process.env["NODE_ENV"] ?? "",
  // SendGrid (for sending emails)
  SENDGRID_API_KEY: process.env["SENDGRID_API_KEY"] ?? "",
};

// Ensure environment has requisite variables, such as secrets.
for (const [key, value] of Object.entries(envVars)) {
  if (!value) {
    throw new Error(`Must set ${key} environment variable!`);
  }
}

export default envVars;
