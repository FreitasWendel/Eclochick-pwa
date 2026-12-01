# Segurança e implantação incremental

## Situação desta etapa

Esta alteração implementa autenticação web por ID + PIN, ativação inicial por QR de uso único, emissão de Firebase Custom Token, recuperação/logout de sessão, provisionamento de hash no backend e limitação de tentativas. O backend usa as serverless functions já presentes em `api/` (Vercel); o site continua estático no Firebase Hosting.

As regras de acesso web estão em `database.rules.json` e são referenciadas pela configuração padrão em `firebase.json`. Elas negam acesso por padrão, isolam cada chocadeira por UID/claim e credencial ativa, e não concedem permissões ao ESP32. Os testes das regras estão em `tests/database.rules.test.js`.

**A proteção ainda não está ativa em produção:** o estado remoto das regras, a configuração Firebase Authentication, as variáveis secretas e o backend publicado não foram verificados nem alterados nesta etapa. Não provisionar PINs nem anunciar o banco de produção como protegido antes de revisar a estrutura real, executar os testes e publicar as regras deliberadamente.

## Estrutura do Realtime Database

Os dados existentes permanecem sob `CHOCADEIRAS/{id}`. O backend usa ainda:

```text
ACCESS_CREDENTIALS/{id}
  # antes da ativação
  activationTokenHash: "<sha256 do token aleatório>"
  activationExpiresAt: <epoch-ms>
  active: false
  # depois da ativação, os campos de token acima são removidos
  salt: "<hex aleatório por PIN>"
  pinHash: "<scrypt N=16384, r=8, p=1, 64 bytes em hex>"
  active: true
  updatedAt: "<ISO-8601>"

AUTH_LOGIN_LIMITS/{sha256(tipo:id-ou-ip)}
  windowStartedAt: <epoch-ms>
  attempts: <contador>
  blockedUntil: <epoch-ms, quando excedido>

AUTH_ACTIVATION_LIMITS/{sha256(tipo:ip-ou-hash-do-token)}
  windowStartedAt: <epoch-ms>
  attempts: <contador>
  blockedUntil: <epoch-ms, quando excedido>
```

O token de ativação tem 256 bits aleatórios, validade padrão de 24 horas e só seu SHA-256 com prefixo de domínio é persistido. O token em claro existe somente na URL codificada no QR durante o provisionamento; depois de validar o token, a página remove-o do histórico e o envia no corpo de requisições `no-store`. A ativação usa transação RTDB para consumir o token uma única vez. O PIN não é persistido. O Admin SDK lê essas credenciais e mantém os contadores por IP e equipamento/token; IDs inexistentes não geram nós de contador. O cliente não deve receber permissões de leitura ou escrita nesses nós. O token Firebase tem `uid == id` e claim `chocadeiraId == id`.

## Configuração do backend (Vercel)

Implante o repositório como projeto Vercel para que `/api/auth/login`, `/api/auth/activation-info`, `/api/auth/activate` e `/api/simular` sejam functions. Configure como variáveis **secretas** no backend:

- `FIREBASE_DATABASE_URL`: URL do RTDB do projeto.
- `FIREBASE_SERVICE_ACCOUNT`: conteúdo JSON de uma Service Account restrita ao projeto. Nunca use prefixo `VITE_`, firmware ou commit.
- `ALLOWED_ORIGINS`: origens exatas separadas por vírgula, por exemplo `https://projeto-senai-3d6bb-95d7a.web.app,https://projeto-senai-3d6bb.firebaseapp.com`. Inclua o domínio real do site usado e não use `*`.
- `SIMULATOR_DATABASE_URL`: opcional; URL de uma instância RTDB **diferente** da produção. Sem ela, o endpoint de simulação responde 404. Não aponte para o banco de produção.

O frontend compilado no Hosting precisa de:

- `VITE_AUTH_API_URL`: URL completa da function, por exemplo `https://<dominio-vercel>/api/auth/login`. Não é segredo.
- Para o teste isolado deste projeto, `VITE_FIREBASE_USE_EMULATOR=true` seleciona um Firebase `demo-` local; `VITE_FIREBASE_DATABASE_EMULATOR_HOST` e `VITE_FIREBASE_AUTH_EMULATOR_HOST` conectam somente aos emuladores. O script `npm run emulator:auth-api` oferece o endpoint local em loopback e usa uma chave RSA descartável gerada em memória, nunca credenciais de produção.

Ative Firebase Authentication no projeto. O backend Admin cria Custom Tokens; o navegador os troca por sessão Firebase. Adicione os domínios Hosting autorizados no Firebase Authentication. O SDK persiste a sessão Firebase. O ID não é salvo em localStorage nem usado para recuperar acesso; uma chave de ID legado de versões antigas é removida ao iniciar.

## Testar a cópia JSON no Emulator Suite

O arquivo `tests/fixtures/chocadeiras.json` contém cópias exatas dos três nós fornecidos. O seed grava essa estrutura apenas no banco do projeto `demo-eclochick-security-pwa`; ele não acessa o projeto real. O seed limpa somente o banco do emulador, importa os três nós sem transformações, cria credenciais separadas com salt/hash e imprime PINs temporários. O PIN em texto puro não é gravado no RTDB nem em arquivo.

Com JDK 21 ou superior, use três terminais PowerShell:

```powershell
# Terminal 1: emuladores locais com regras web seguras
npm run emulator:database
```

```powershell
# Terminal 2: semear somente depois que os emuladores estiverem prontos
$env:FIREBASE_DATABASE_EMULATOR_HOST = "127.0.0.1:9100"
npm run emulator:seed
npm run emulator:auth-api
```

```powershell
# Terminal 3: executar o PWA sem conexão com Firebase de produção
$env:VITE_FIREBASE_USE_EMULATOR = "true"
$env:VITE_FIREBASE_DATABASE_EMULATOR_HOST = "127.0.0.1:9100"
$env:VITE_FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9199"
$env:VITE_AUTH_API_URL = "http://127.0.0.1:4242/api/auth/login"
npm run dev -- --host 127.0.0.1 --port 5176
```

Abra `http://127.0.0.1:5176` e use os PINs impressos pelo seed. Para verificar regras automatizadas, execute `npm run test:rules`; esse comando usa outro projeto `demo-` na porta padrão 9000 e não toca na base semeada nem na produção. `firebase.emulator.json` aponta para `database.rules.emulator.json`, que mantém o escopo autenticado por equipamento e valida leituras gravadas diretamente no Emulator. A temperatura aceita nessa regra usa o envelope operacional global já definido pelas fases das espécies (36,5°C a 37,8°C), não uma faixa física presumida para o sensor; a interface e os serviços aplicam os limites exatos da fase. A umidade aceita vai de 0% a 100%. A configuração de produção continua usando `database.rules.json`, que nega gravações web em `sensores` e `status`. Nunca publique as regras de emulador.

## Testar ativação por QR localmente

Este fluxo usa um conjunto separado de emuladores (projeto fixo `demo-eclochick-activation`, Authentication em `127.0.0.1:9299`, RTDB em `127.0.0.1:9200`, API em `127.0.0.1:4342` e PWA em `127.0.0.1:5178`). Não compartilha o banco do teste de login, não acessa produção e não publica regras. `npm run emulator:activation:seed` limpa somente esse RTDB local e importa, sem transformar, os três registros de `tests/fixtures/chocadeiras.json`; ele não cria PINs nem credenciais.

Abra quatro terminais PowerShell:

```powershell
# 1: iniciar Authentication e RTDB Emulator com as regras do repositório
npm run emulator:activation
```

```powershell
# 2: importar os dados de teste e iniciar a API local
npm run emulator:activation:seed
npm run emulator:activation:api
```

```powershell
# 3: iniciar o PWA ligado exclusivamente ao Emulator de ativação
npm run emulator:activation:pwa
```

```powershell
# 4: gerar um QR descartável para um dos registros de teste
npm run emulator:activation:provision -- CHOC-001
```

O provisionador gera o token com CSPRNG, guarda somente seu hash no RTDB, não imprime o token em claro e grava o QR como SVG protegido em `.local/activation-qr/activation-CHOC-001.svg` (diretório ignorado pelo Git). O token padrão expira em 24 horas. Equipamentos já ativados e códigos ainda válidos não podem receber um novo código pelo provisionador; reativação precisa de um procedimento manual seguro no backend. Abra `http://127.0.0.1:5178` e leia o QR em uma tela/dispositivo acessível ao navegador. A rota `/activate` consulta o backend, mostra apenas o ID, exige PIN numérico e confirmação, autentica com o Custom Token emitido e redireciona à área autenticada. O QR consumido e códigos expirados são rejeitados.

Para validar tudo de novo, execute `npm run test:activation`; os testes automatizados limpam e semeiam apenas o Emulator isolado de ativação. Teste manual por telefone/câmera exige configurar HTTPS local para este conjunto de portas; não reutilize os proxies do teste anterior sem conferir seus destinos. Esta etapa não confirma a leitura física da câmera.

### Provisionamento operacional por desenvolvedor (não executado nesta tarefa)

Há um CLI separado, sem rota administrativa no site: `npm run provision:activation -- <ID>`. Ele não foi executado nesta tarefa. Antes de usá-lo em operação real, defina no terminal seguro `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL` HTTPS, `ACTIVATION_BASE_URL` (página `/activate` HTTPS do site) e `ALLOWED_ORIGINS` contendo a origem do site. Forneça credenciais Admin de menor privilégio por ADC ou `FIREBASE_SERVICE_ACCOUNT` apenas no ambiente do operador; o CLI confere se o projeto das credenciais corresponde ao ID configurado e se a origem do QR está liberada pela API.

O comando recusa projeto `demo-`, URL RTDB que não corresponda ao projeto configurado, origem não HTTPS/não autorizada e qualquer ambiente com `FIREBASE_DATABASE_EMULATOR_HOST`. Antes de acessar o banco, exige a frase interativa `PROVISIONAR <ID> EM <PROJECT_ID>`. O ID deve já existir, a chocadeira precisa estar ativa e não pode ter PIN previamente criado. O token não aparece no terminal; o QR privado é salvo em `.local/activation-qr/`, ignorado pelo Git e protegido por ACL local. Transfira o SVG ao comprador por canal privado. Para registros desativados ou já ativados, use um processo de recuperação aprovado; este CLI não reativa nem substitui PINs.

Esse procedimento descreve a ferramenta, não a autorização de produção: backend/Auth/regras ainda devem ser revisados e configurados antes de operar. Nesta tarefa, credenciais reais não foram carregadas, o CLI operacional não foi executado e nenhum QR real foi criado. Nenhuma regra deve ser publicada como parte dos comandos de teste.

## Teste manual pelo celular (HTTPS na rede local)

Este modo serve o PWA em HTTPS com um certificado local e encaminha Auth, RTDB e `/api` aos processos de loopback existentes. Não reinicia nem semeia os emuladores, não usa Firebase de produção e não publica nada. O telefone e o computador precisam estar na mesma rede Wi-Fi privada.

1. No PowerShell, confira o IPv4 privado do computador com `ipconfig` (por exemplo, `192.168.1.173`) e gere um certificado local:

   ```powershell
   npm run emulator:phone-cert -- -IpAddress 192.168.1.173
   ```

   Os arquivos são criados em `.local/phone-test/`, ignorada pelo Git. Transfira somente `phone-test-root.cer` ao telefone por USB/AirDrop ou outro meio local confiável. Instale e confie nele como certificado de autoridade raiz no telefone. Não compartilhe `phone-test-server.pfx`; ele contém a chave privada HTTPS. A CA de teste expira em 3 meses e o certificado do servidor em 30 dias. Remova a CA do telefone ao terminar.

2. Reinicie a API local para permitir apenas a origem HTTPS desta máquina. Encerre o processo anterior de `emulator:auth-api` e, em um terminal PowerShell, defina o mesmo IP:

   ```powershell
   $env:EMULATOR_PHONE_ORIGIN = "https://192.168.1.173:5177"
   npm run emulator:auth-api
   ```

3. Em outro terminal, inicie o frontend HTTPS e os proxies locais. Eles só aceitam um IPv4 privado e se vinculam ao IP da rede local; Auth/RTDB/API continuam nos serviços de loopback:

   ```powershell
   $env:PHONE_TEST_HOST = "192.168.1.173"
   npm run emulator:phone
   ```

   Não crie encaminhamento de portas no roteador nem exponha esses serviços à Internet. Se o firewall bloquear o acesso, solicite ao administrador uma regra TCP limitada aos ports 5177, 9101 e 9198, ao IPv4 local do computador e a `LocalSubnet`, usando somente o perfil de rede confiável atual (Domain/Private; nunca Public). Não execute `emulator:seed`; os registros e PINs atuais permanecem no emulador.

4. No telefone, depois de instalar e confiar na CA, abra `https://192.168.1.173:5177`. Permita o acesso à câmera. Entre com o ID e o PIN de teste já emitido pelo seed atual (o PIN não vai na URL).

5. Para testar leitura real, exiba o QR Code da chocadeira em outro dispositivo/monitor pela opção **QR Code da Chocadeira** e, no telefone, use **Ler QR Code**. O conteúdo do QR deve conter somente o endereço local do PWA e `?id=<ID>`; após a leitura, confirme que o ID foi preenchido, que o PIN ainda é solicitado e que um PIN incorreto não autentica. Repita com outro ID depois de sair da sessão.

O dispositivo físico precisa completar os passos de confiança do certificado e permissão da câmera; o teste de câmera deve ser registrado como manual. O certificado e a chave local não são credenciais de Firebase. Ao encerrar, pare o servidor `emulator:phone` e a API local, e remova o certificado raiz do telefone.

## Provisionar ou trocar PIN

1. Confirme que as regras já negam ao cliente acesso a `ACCESS_CREDENTIALS` e `AUTH_LOGIN_LIMITS`.
2. Crie manualmente o equipamento em `CHOCADEIRAS/{id}` no console autorizado.
3. Configure credenciais Admin localmente via Application Default Credentials (`gcloud auth application-default login`) ou variável secreta `FIREBASE_SERVICE_ACCOUNT`, e `FIREBASE_DATABASE_URL`.
4. Execute `npm run provision:chocadeira -- <ID>`. O PIN é digitado duas vezes sem eco no terminal. Use `--rotate` para trocar um PIN existente (a rotação revoga sessões) ou `--disable` para desativar a credencial e revogar sessões Firebase.
5. A checagem imediata de desativação nas regras é necessária para cortar tokens já emitidos enquanto ainda forem válidos.

O provisionamento falha se o nó do equipamento não existir. Não há cadastro público nem tela administrativa.

## Regras Realtime Database e ESP32

O frontend usa:

- leitura: `CHOCADEIRAS/{id}`, `sensores`, `status`, `ciclos/ativo`, `historico`, `.info/connected`;
- escrita: `ciclos/ativo`, `historico/{cicloId}` e `config`; o simulador também escreve `sensores` e `status`.

As regras de produção permitem ao proprietário autenticado ler sensores/status, ciclos e histórico, e alterar configuração/ciclo ativo/adicionar histórico. O acesso ao nó pai `CHOCADEIRAS/{id}`, a outra chocadeira e aos nós de credenciais/limites é negado. Escritas web em `sensores` e `status` também são negadas. O teste de autenticação usa essas mesmas regras no Emulator Suite.

Não há firmware ESP32 neste repositório e não há telemetria física ativa. Portanto, nenhuma identidade ou permissão do dispositivo foi inventada. A regra padrão bloqueia dispositivos não autenticados; quando o firmware existir, mapear seus caminhos e implementar identidade individual, sem PIN web nem Service Account, antes de conceder permissões mínimas específicas. As regras atuais ainda precisam ser comparadas com a estrutura real do RTDB e testadas em ambiente controlado antes de publicar, pois uma regra root restritiva pode interromper um dispositivo que venha a ser conectado.

Para validar as regras web localmente, com Firebase CLI instalado e JDK 21 ou superior:

```powershell
npm run test:rules
```

Esse teste usa `database.rules.json` no Firebase Emulator Suite. Não afeta o banco de produção.

## API de simulação

`api/simular.js` exige ID token Firebase válido e claim/UID da mesma chocadeira. Também só grava em `SIMULATOR_DATABASE_URL`, recusando usar o mesmo host do banco de produção. A rota pública do simulador foi removida do build de produção e, em desenvolvimento, exige o emulador RTDB. A function não substitui a necessidade de regras do banco.

## Validação e publicação

Executar `npm test`, `npm run test:rules`, `npm run lint` e `npm run build`. Antes de publicar regras, comparar os caminhos com os dados reais e confirmar as operações do PWA. Após configurar e validar backend e Authentication, provisionar equipamentos somente depois que as regras estiverem ativas. O deploy abaixo publica somente Hosting:

```powershell
npm run build
firebase deploy --only hosting
```

O comando acima publica apenas Hosting, não functions da Vercel nem regras Realtime Database. A publicação deliberada das regras web é separada:

```powershell
firebase deploy --only database
```

Esse comando usa `database.rules.json` via `firebase.json`. Não execute antes de revisar o estado atual do RTDB, fazer backup e aprovar os testes. Não é necessário liberar acesso ao ESP32 nesta etapa; até sua futura implementação, o dispositivo fica negado por padrão.
