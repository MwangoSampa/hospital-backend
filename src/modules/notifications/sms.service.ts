import africastalking from 'africastalking';

const at = africastalking({
  apiKey: process.env.AFRICASTALKING_API_KEY as string,
  username: process.env.AFRICASTALKING_USERNAME as string,
});

const smsClient = at.SMS;

// Zambian numbers: turn "0977123456" into "+260977123456".
// If the number already starts with "+" we leave it alone.
function formatZambianNumber(phone: string): string {
  if (phone.startsWith('+')) return phone;
  const digitsOnly = phone.replace(/\D/g, '');
  const withoutLeadingZero = digitsOnly.replace(/^0/, '');
  return `+260${withoutLeadingZero}`;
}

export async function sendSms(phone: string, message: string): Promise<void> {
  const to = formatZambianNumber(phone);

  const result = await smsClient.send({
    to: [to],
    message,
  });

  const recipients = (result as any)?.SMSMessageData?.Recipients ?? [];
  const failed = recipients.find((r: any) => r.status !== 'Success');
  if (failed) {
    throw new Error(`Africa's Talking rejected the SMS: ${failed.status}`);
  }
}