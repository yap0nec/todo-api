import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { Env } from '../config/env.js';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport?: Transporter;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SMTP_URL', { infer: true });
    if (url) this.transport = createTransport(url);
  }

  // Без SMTP_URL лист виводиться в консоль
  async send(to: string, subject: string, text: string) {
    if (!this.transport) {
      this.logger.log(`Лист для ${to}\nТема: ${subject}\n${text}`);
      return;
    }
    await this.transport.sendMail({
      from: 'todo-api <no-reply@todo.local>',
      to,
      subject,
      text,
    });
  }
}
