import env from "../env";
import sgMail from "@sendgrid/mail";

sgMail.setApiKey(env.SENDGRID_API_KEY);


interface SendGridEmailData {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendEmail(msg: SendGridEmailData) {
  console.log(`Send email from ${msg.from} to ${msg.to}: ${msg.subject}`);
  if (env.NODE_ENV === "production") {
    try {
      const response = await sgMail.send(msg);
      console.log(response[0].statusCode);
      console.log(response[0].headers);
      return true;
    } catch (error: unknown) {
      console.error(error);
      return false;
    }
  }
  else {
    console.log(`Simulated email send: ${msg.text}`);
    return true;
  }
}
