import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Reading, Task } from './protocol.ts'

// A fixed program for both transports. No host names, workspace paths or panel
// values enter the shell. Only short command names, never argv, leave the host.
const program = String.raw`
export PATH=/usr/bin:/bin:/usr/sbin:/sbin LC_ALL=C
cd / || exit 1
os=$(uname -s)
case "$os" in
  Darwin) total=$(sysctl -n hw.memsize) ;;
  Linux) page=$(getconf PAGESIZE 2>/dev/null || echo 4096) ;;
  *) exit 1 ;;
esac

linux_sample() {
  # Sample process and host ticks over the same second. getline tolerates a
  # process disappearing between listing /proc and opening its stat file.
  {
    printf '%s\n' /proc/stat /proc/[0-9]*/stat
    printf '%s\n' /proc/stat /proc/[0-9]*/stat
  } | awk -v page="$page" '
  {
    f=$0
    if(f=="/proc/stat" && round==1) system("sleep 1")
    ok=(getline line < f)
    close(f)
    if (ok<=0) next
    if (f=="/proc/stat") {
      split(line,a)
      prev=total; prevIdle=idle
      total=0; for(i=2;i<=9;i++) total+=a[i]
      idle=a[5]+a[6]
      dt=total-prev
      round++
      if(round==2 && dt>0) print "C",100*(dt-idle+prevIdle)/dt
      next
    }
    pid=f; sub("^/proc/","",pid); sub("/stat$","",pid)
    cmd=line; sub(/^[0-9]+ \(/,"",cmd); sub(/\) [^ ] .*/,"",cmd)
    sub(/^.*\) /,"",line); split(line,b)
    if (length(b)<22) next
    id=pid ":" b[20]; ticks=b[12]+b[13]
    if (round==1) old[id]=ticks
    else if (dt>0 && b[22]>0)
      print pid, (id in old ? 100*(ticks-old[id])/dt : 0), b[22]*page/1024, substr(cmd,1,32)
  }'
  awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2}
       END {if(t && a!="") printf "M %.0f %.0f\n",(t-a)*1024,t*1024}' /proc/meminfo
}

mac_sample() {
  iostat -c 2 -w 1 -n 0 | awk 'END {if ($3 ~ /^[0-9]+$/) print "C",100-$3}'
  vm_stat | awk -v t="$total" '
    NR==1 {page=$8}
    /^Anonymous pages:|^Pages wired down:|^Pages occupied by compressor:/ {used+=$NF}
    /^Pages purgeable:/ {used-=$NF}
    END {if(page && used>0) printf "M %.0f %.0f\n",used*page,t}'
  ps -A -o pid=,pcpu=,rss=,ucomm= | awk -v cores="$(sysctl -n hw.logicalcpu)" '
    $1+0>0 {print $1,$2/cores,$3,substr($0,index($0,$4),32)}'
}

sample() {
  if [ "$os" = Darwin ]; then mac_sample; else linux_sample; fi |
    awk '/^[CM] / {print;next}
      /^[0-9]+ / {
        for(k=2;k<=3;k++) {
          for(i=1;i<=5;i++) if(rows[k,i]=="" || $k+0>scores[k,i]) break
          if(i>5) continue
          for(j=5;j>i;j--){rows[k,j]=rows[k,j-1];scores[k,j]=scores[k,j-1]}
          rows[k,i]=$0; scores[k,i]=$k+0
        }
      }
      END {for(k=2;k<=3;k++) for(i=1;i<=5;i++) if(rows[k,i]!="") print "P",rows[k,i]}'
  # BusyBox lacks df -l. Only pass local block mounts to its fallback.
  (df -kPl 2>/dev/null || {
    set -- /
    while read -r dev mount rest; do
      case "$dev" in /dev/*) set -- "$@" "$mount" ;; esac
    done < /proc/mounts
    df -kP "$@"
  }) | awk -v os="$os" '
    NR>1 && $2+0>0 && $4 ~ /^-?[0-9]+$/ {
      dev=$1; size=$2; avail=$4
      for (i=0;i<5;i++) sub(/^[^[:space:]]+[[:space:]]+/,"")
      if (os=="Darwin") {
        if ($0!="/" && $0 !~ /^\/Volumes\//) next
        sub(/s[0-9]+(s[0-9]+)?$/,"",dev)
      } else if ($0!="/" && (dev ~ /^(tmpfs|devtmpfs|overlay|shm|squashfs|\/dev\/loop)/ || $0 ~ /^\/(sys|proc|run|dev|snap|boot|etc|var\/lib\/(docker|containers))(\/|$)/)) next
      if(!seen[dev]++ && n++<32) print "D",size,avail,substr($0,1,100)
    }'
}
`
export const once = program + '\nsample\n'
// Hard lifetime also bounds work if the desktop dies before releasing the terminal.
export const stream =
  program +
  `
i=0
while [ "$i" -lt 120 ]; do
  i=$((i+1))
  echo "BEGIN $i"
  sample 2>/dev/null
  echo "END $i"
  sleep 4
done
`

export function parse(lines: string[]): Reading {
  const data: Reading = { cpu: null, ram: null, disks: [], processes: [] }
  const tasks = new Map<number, Task>()
  for (const raw of lines) {
    const line = raw.replace(/[\x00-\x1f\x7f]/g, '').trim()
    const [kind, a, b, c, ...rest] = line.split(/\s+/)
    const x = Number(a),
      y = Number(b)
    if (!Number.isFinite(x) || x < 0) continue
    if (kind === 'C' && x <= 100) data.cpu = Math.round(x)
    if (kind === 'M' && Number.isSafeInteger(y) && y > 0 && x <= y) data.ram = { used: x, total: y }
    if (
      kind === 'D' &&
      Number.isSafeInteger(x * 1024) &&
      x > 0 &&
      Number.isFinite(y) &&
      y <= x &&
      c?.startsWith('/')
    ) {
      data.disks.push({
        name: [c, ...rest].join(' ').slice(0, 100),
        used: (x - Math.max(0, y)) * 1024,
        total: x * 1024
      })
    }
    if (
      kind === 'P' &&
      Number.isSafeInteger(x) &&
      x > 0 &&
      Number.isFinite(y) &&
      y >= 0 &&
      Number.isFinite(+c) &&
      +c >= 0 &&
      rest.length
    ) {
      tasks.set(x, { pid: x, name: rest.join(' ').slice(0, 32), cpu: y, rss: +c * 1024 })
    }
  }
  data.processes = [...tasks.values()]
  if (data.cpu === null && !data.ram && !data.disks.length) throw Error('No metrics available')
  return data
}
export async function localReading() {
  const { stdout } = await promisify(execFile)('/bin/sh', ['-c', once], {
    timeout: 4200,
    maxBuffer: 65536,
    cwd: '/',
    env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }
  })
  return parse(stdout.split('\n'))
}
