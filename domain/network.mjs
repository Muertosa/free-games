// Cloudflare supplies the connecting address. Group rotating IPv6 addresses by /64.
export function network(ip){
  if(!ip)return 'unknown';
  if(!ip.includes(':'))return ip;
  if(!/^[a-fA-F0-9:]{2,39}$/.test(ip))return 'unknown';
  const [left,right]=ip.toLowerCase().split('::');
  const first=left?left.split(':'):[];
  const last=right?right.split(':'):[];
  if(first.length+last.length>8)return 'unknown';
  return first.concat(Array(8-first.length-last.length).fill('0'),last)
    .slice(0,4).map(group=>parseInt(group,16).toString(16)).join(':');
}

export function sourceOf(request){
  return network(request.headers.get('cf-connecting-ip'));
}
