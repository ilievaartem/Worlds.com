import {Boot} from '../../src/Boot';
import {siteMetadata} from './siteMetadata';
export const metadata=siteMetadata('/');
export default function Page(){return <Boot/>}
