#!/bin/bash
# Instala (ou conserta) o Vigia do Retorno no Mac Nicolly.
# A cada 30 segundos ele confere se o adaptador da TV de retorno (USB 10/100/1G/2.5G LAN)
# está com o endereço 192.168.10.1. Se o Mac perdeu o endereço (queda de energia, reinício),
# ele coloca de volta e reinicia a transmissão do app Retorno.
# Uso: curl -fsSL https://igrejaunaspec.com/manual/arquivos/instalar-vigia-retorno.sh | sudo bash
# Para remover: curl -fsSL https://igrejaunaspec.com/manual/arquivos/instalar-vigia-retorno.sh | sudo bash -s remover
set -e
if [ "$(id -u)" != "0" ]; then
  echo "Rode com sudo: curl -fsSL https://igrejaunaspec.com/manual/arquivos/instalar-vigia-retorno.sh | sudo bash"
  exit 1
fi

SCRIPT=/usr/local/sbin/vigia-retorno.sh
PLIST=/Library/LaunchDaemons/com.igreja.vigia-retorno.plist
LOG=/var/log/vigia-retorno.log

launchctl bootout system "$PLIST" 2>/dev/null || true

if [ "$1" = "remover" ]; then
  rm -f "$PLIST" "$SCRIPT"
  echo "PRONTO: Vigia do Retorno removido."
  exit 0
fi

mkdir -p /usr/local/sbin
cat > "$SCRIPT" <<'SH'
#!/bin/bash
# Vigia do Retorno: mantém o endereço 192.168.10.1 no cabo da TV de retorno.
SERV="USB 10/100/1G/2.5G LAN"
IP=192.168.10.1
MASK=255.255.255.0
LOG=/var/log/vigia-retorno.log
PATH=/usr/sbin:/usr/bin:/sbin:/bin

DEV=$(networksetup -listallhardwareports | grep -A1 "^Hardware Port: $SERV\$" | awk '/^Device:/{print $2}')
[ -z "$DEV" ] && exit 0                                   # adaptador não está plugado
ifconfig "$DEV" 2>/dev/null | grep -q "status: active" || exit 0   # cabo sem conexão (PC da frente desligado)
tem_ip() { ifconfig "$DEV" | grep -q "inet $IP "; }
tem_ip && exit 0                                          # tudo certo

echo "$(date '+%d/%m %H:%M:%S') sem endereco no $DEV, consertando" >> "$LOG"
networksetup -setmanual "$SERV" $IP $MASK 2>>"$LOG"
sleep 2
if ! tem_ip; then
  networksetup -setnetworkserviceenabled "$SERV" off
  sleep 3
  networksetup -setnetworkserviceenabled "$SERV" on
  sleep 6
fi
tem_ip || { ifconfig "$DEV" inet $IP netmask $MASK; sleep 1; }

if tem_ip; then
  U=$(stat -f %u /dev/console)
  if [ -n "$U" ] && [ "$U" != "0" ]; then
    launchctl kickstart -k gui/$U/com.igreja.tela 2>>"$LOG" || true
  fi
  echo "$(date '+%d/%m %H:%M:%S') endereco ok, transmissao reiniciada" >> "$LOG"
else
  echo "$(date '+%d/%m %H:%M:%S') nao consegui colocar o endereco" >> "$LOG"
fi
SH
chown root:wheel "$SCRIPT"
chmod 755 "$SCRIPT"

cat > "$PLIST" <<'PL'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.igreja.vigia-retorno</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>/usr/local/sbin/vigia-retorno.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>30</integer>
</dict>
</plist>
PL
chown root:wheel "$PLIST"
chmod 644 "$PLIST"
touch "$LOG"

launchctl bootstrap system "$PLIST"
sleep 3
if launchctl print system/com.igreja.vigia-retorno >/dev/null 2>&1; then
  echo "PRONTO: Vigia do Retorno instalado e ligado. Ele confere o cabo da TV a cada 30 segundos."
else
  echo "ERRO: o Vigia do Retorno nao ligou. Mande esta tela para o Claude."
  exit 1
fi
