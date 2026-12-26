import 'reflect-metadata';
import {All, Controller, Inject, Module, Req, Res} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import type {NestExpressApplication} from '@nestjs/platform-express';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {resolve} from 'node:path';

type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
type Routes = {account: Handler; rooms: Handler};
const routes = Symbol('worlds-routes');

@Controller('api')
class PlayerController {
  constructor(@Inject(routes) private readonly handlers: Routes) {}

  @All('account/*path')
  account(@Req() req: IncomingMessage, @Res() res: ServerResponse) {
    return this.handlers.account(req, res);
  }

  @All('*path')
  rooms(@Req() req: IncomingMessage, @Res() res: ServerResponse) {
    return this.handlers.rooms(req, res);
  }
}

@Module({})
class PlayerModule {}

export async function createPlayer(handlers: Routes) {
  const app = await NestFactory.create<NestExpressApplication>({
    module: PlayerModule,
    controllers: [PlayerController],
    providers: [{provide: routes, useValue: handlers}],
  }, {
    // Account routes read the raw stream and enforce a 24 KB request limit.
    bodyParser: false,
  });
  app.disable('x-powered-by');
  app.useStaticAssets(resolve('public/imported'), {
    prefix: '/imported/', index: false, redirect: false,
    setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });
  app.useStaticAssets(resolve('client/out'), {redirect: false});
  await app.init();
  return app;
}
