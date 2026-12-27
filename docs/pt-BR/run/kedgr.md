# Faça o deploy num servidor

::: tip Em resumo
O [Kedgr](https://kedgr.com/) põe o exemplo num servidor Linux seu e dá a ele um endereço público. O KurrentDB e o
Automated Applicants rodam como apps do Docker Compose, os dois workers e a aplicação web como serviços do Docker Swarm.
Os arquivos que descrevem isso ficam na pasta `.kedgr/` do repositório. Esta página mostra o que eles dizem e depois como
preparar um servidor, enviar as imagens, fazer o deploy e remover tudo de novo.
:::

Você não precisa desta página para aprender com o exemplo. [Rode com o Aspire](/pt-BR/run/aspire) basta para isso.
Continue se quiser ver o que é preciso para rodar os mesmos programas em outro lugar que não a sua máquina.

## O que é o Kedgr {#what-kedgr-is}

Na sua máquina, o Aspire sobe tudo para você. Num servidor, alguém precisa subir cada programa na ordem certa, com as
configurações certas, subir de novo depois de uma queda e trocá-lo quando sai uma nova versão.

O [Kedgr](https://github.com/fredimachado/kedgr) faz esse trabalho. É um programa só, com duas metades. No servidor ele
roda como o **agente**, ao lado do Docker. Na sua máquina ele é a **CLI**, que conversa com o agente por uma rede privada.
Você descreve o que deve rodar num **manifesto**, um arquivo YAML no repositório, e o Kedgr deixa o servidor igual a ele.

Três palavras aparecem em todo comando:

- O **projeto** é `loan-application`, como diz o manifesto.
- Um **ambiente** é um lugar onde o projeto roda. Os manifestos descrevem dois, `dev` e `prod`, e cada comando escolhe
  um, como `-e dev`.
- Um **app** é uma coisa que o Kedgr roda. Um **app de imagem** roda uma imagem como um
  [serviço do Docker Swarm](https://docs.docker.com/engine/swarm/how-swarm-mode-works/services/). Um **app Compose** roda
  um arquivo do Docker Compose.

## Os arquivos em `.kedgr/` {#the-files-in-kedgr}

| Arquivo | O que ele guarda |
|---|---|
| [`kedgr.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.yml) | O manifesto base: os cinco apps, as configurações, as verificações de saúde e a ordem |
| [`kedgr.dev.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.dev.yml) | O ambiente `dev`: logs mais detalhados, o endereço público e a conta da Cloudflare |
| [`kedgr.prod.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.prod.yml) | Um ambiente `prod` de exemplo. Ele diz só `protected: true` e não tem endereço público. |
| [`compose/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr/compose) | Um arquivo Compose para o KurrentDB e um para o Automated Applicants |

O Kedgr lê primeiro o `kedgr.yml` e põe por cima dele o arquivo do ambiente escolhido.

| App | Tipo | O que ele roda | Sobe depois de |
|---|---|---|---|
| `kurrentdb` | Compose | O KurrentDB, com os eventos num volume | |
| `credit-check` | Imagem | O worker Credit Check | `kurrentdb` |
| `decision-engine` | Imagem | O worker Decision Engine | `kurrentdb` |
| `underwriting-webapp` | Imagem | A aplicação web. Pública. | `kurrentdb` |
| `automated-applicants` | Compose | Envia quatro pedidos e termina | Os três acima |

```mermaid
flowchart LR
  B["Navegador"] --> CF["Cloudflare"]
  CF -- "túnel" --> W["underwriting-webapp"]
  W --> K[("kurrentdb")]
  C["credit-check"] --> K
  D["decision-engine"] --> K
  A["automated-applicants<br/>uma vez"] --> K
```

Nenhuma porta do servidor fica aberta para a internet. O Kedgr roda nele o conector de um
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/). O conector
liga para a Cloudflare de dentro para fora, e os pedidos dos visitantes voltam por essa conexão.

::: details Mais fundo: o que muda em relação ao Aspire
- **Ordem.** O Aspire sobe os quatro programas juntos, assim que o KurrentDB está saudável. Aqui o `depends_on` faz o
  Automated Applicants esperar até os dois workers estarem de pé, então o primeiro pedido recebe o score na hora. Sem isso,
  nada se perderia: um grupo de assinatura novo começa no primeiro evento do seu stream, como explica
  [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).
- **Dados.** O `kurrentdb` está marcado com `stateful: true` e guarda os eventos num volume com nome. O Kedgr nunca troca
  o contêiner dele por conta própria. No Aspire, um contêiner novo começa vazio.
- **String de conexão.** Cada programa recebe `ConnectionStrings__eventstore` do manifesto, com o valor
  `kurrentdb://eventstore:2113?tls=false`. No Aspire, quem a define é o `WithReference`.
- **Saúde.** O Kedgr chama `/health` em cada app de imagem a cada dez segundos. Como na sua máquina, uma resposta saudável
  só quer dizer que o KurrentDB pode ser alcançado. Ela não diz nada sobre
  [eventos estacionados](/pt-BR/operations/parked-events).
- **Traces.** O manifesto não define um endereço para a telemetria, então os logs vão para o Docker e os traces não vão
  para lugar nenhum. [O que vigiar em produção](/pt-BR/beyond/monitoring) diz o que acrescentar.
:::

::: warning Quem tem o endereço pode decidir
O exemplo não tem login. Num endereço público, qualquer visitante pode aprovar e negar pedidos. As pessoas nele são
inventadas, então nada se perde, mas nunca ponha dados de verdade ali.
[Segurança num sistema de verdade](/pt-BR/beyond/security) mostra o que falta.
:::

## Antes de começar {#before-you-start}

Você precisa de:

- **Um servidor Linux** com systemd, em que você entra com uma chave SSH, com um endereço privado que a sua máquina
  alcança, por exemplo pelo [WireGuard](https://www.wireguard.com/) ou pelo [Tailscale](https://tailscale.com/).
- **A CLI do Kedgr**, versão 3.3.0 ou mais nova. O [site do Kedgr](https://kedgr.com/) mostra como instalar. Confira com
  `kedgr version`.
- **O Docker** na sua máquina, para construir as imagens.
- **Um lugar para as imagens.** O manifesto usa o
  [registro de contêineres](https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
  do GitHub, o `ghcr.io`.
- **Um domínio na Cloudflare**, para o endereço público.

### Adapte os manifestos {#make-the-manifests-yours}

Os manifestos publicam a minha cópia. Mude isto antes de usá-los:

| O quê | Onde |
|---|---|
| As imagens, `ghcr.io/fredimachado/…` | `kedgr.yml`, três vezes, e `compose/automated-applicants.yml` |
| O usuário do registro, `fredimachado` | `registries` no `kedgr.yml` |
| O endereço público, `loan-dev.skynet.homes` | `hostnames` no `kedgr.dev.yml` |
| A conta da Cloudflare, `account_id` | `ingress` no `kedgr.dev.yml` |

Depois confira, na pasta raiz do repositório. Este comando lê os arquivos na sua máquina e não muda nada:

```sh
kedgr config validate -e dev
```

## Passo 1: envie as imagens {#step-1-push-the-images}

Nada no repositório constrói as imagens sozinho, então construa as quatro e envie. Você precisa de um token do GitHub que
possa gravar pacotes. Troque `fredimachado` pelo seu nome:

::: code-group
```sh [Bash]
docker login ghcr.io --username fredimachado
push() {
  docker buildx build --platform linux/amd64 --push \
    -f "src/LoanApplication.EventSourcing.$2/Dockerfile" \
    -t "ghcr.io/fredimachado/loan-application-$1:v0.1.0" .
}
push automated-applicants AutomatedApplicants
push credit-check CreditCheck
push decision-engine DecisionEngine
push underwriting-webapp Underwriting.WebApp
```
```powershell [PowerShell]
docker login ghcr.io --username fredimachado
$images = [ordered]@{
  'automated-applicants' = 'AutomatedApplicants'
  'credit-check'         = 'CreditCheck'
  'decision-engine'      = 'DecisionEngine'
  'underwriting-webapp'  = 'Underwriting.WebApp'
}
foreach ($app in $images.Keys) {
  $project = "LoanApplication.EventSourcing.$($images[$app])"
  docker buildx build --platform linux/amd64 --push `
    -f "src/$project/Dockerfile" `
    -t "ghcr.io/fredimachado/loan-application-${app}:v0.1.0" .
}
```
:::

Rode isto, e todos os comandos abaixo, na pasta raiz do repositório. Para um servidor com processador ARM, use
`linux/arm64`.

## Passo 2: prepare o servidor {#step-2-set-up-the-server}

O `kedgr setup` instala o Docker se ele não existir, instala o agente e cria o ambiente. Ele não publica nada. Veja antes
o que ele faria, com o seu login e o seu endereço:

```sh
kedgr setup -e dev --host ops@10.0.0.5 --listen 10.0.0.5:7710 --dry-run
kedgr setup -e dev --host ops@10.0.0.5 --listen 10.0.0.5:7710
```

O setup guarda uma cópia da chave de criptografia do agente em `~/.kedgr/keys`. Guarde outra cópia num gerenciador de
senhas.

## Passo 3: defina os segredos {#step-3-set-the-secrets}

O manifesto cita dois segredos. O agente os guarda criptografados, e eles nunca ficam no repositório.

| Segredo | O que é |
|---|---|
| `GHCR_TOKEN` | Um token do GitHub que pode ler os seus pacotes, para o servidor baixar as imagens |
| `CLOUDFLARE_API_TOKEN` | Um token para o túnel e o registro DNS. O Kedgr o cria quando você entra na Cloudflare. |

```sh
kedgr secret set GHCR_TOKEN --registry ghcr.io -e dev
kedgr cloudflare login
kedgr cloudflare connect -e dev
```

O `secret set` pede o valor num prompt escondido, então ele não vai parar no histórico do seu shell. O `cloudflare login`
abre o seu navegador.

## Passo 4: faça o deploy {#step-4-deploy}

::: code-group
```sh [Bash]
kedgr ingress apply -e dev
kedgr deploy -e dev --version credit-check=v0.1.0 \
  --version decision-engine=v0.1.0 \
  --version underwriting-webapp=v0.1.0
```
```powershell [PowerShell]
kedgr ingress apply -e dev
kedgr deploy -e dev --version credit-check=v0.1.0 `
  --version decision-engine=v0.1.0 `
  --version underwriting-webapp=v0.1.0
```
:::

O `ingress apply` cria o túnel. O `deploy` sobe os cinco apps na ordem. Ele espera o KurrentDB, os workers e a aplicação
web ficarem saudáveis, mas pode terminar enquanto o Automated Applicants ainda está enviando os pedidos. Esse não tem
`--version`, porque o arquivo Compose dele já diz qual é a imagem.

Veja o resultado:

```sh
kedgr ps -e dev
kedgr ingress status -e dev
kedgr logs automated-applicants -e dev
```

O último deve terminar com "All loan requests have been appended to the stream." Se ainda não terminou, espere alguns
segundos e rode de novo. Depois abra o endereço da aplicação web e siga [Experimente](/pt-BR/run/try-it) por lá.

## Tarefas do dia a dia {#everyday-tasks}

**Publicar uma nova versão.** Envie uma imagem com uma tag nova e faça o deploy só daquele app. Os outros ficam como
estão:

```sh
kedgr deploy credit-check -e dev --version v0.1.1
```

**Enviar mais quatro pedidos.** O Automated Applicants termina quando acaba o trabalho. Reinicie para rodar mais uma vez:

```sh
kedgr restart automated-applicants -e dev
```

**Ler os logs.** O `--follow` continua mostrando linhas novas até você apertar Ctrl+C:

```sh
kedgr logs decision-engine -e dev --follow
```

**Depois que o KurrentDB reiniciar,** você não precisa fazer nada. Os workers e a aplicação web assinam de novo sozinhos.
O log de um worker mostra isso, com "dropped; resubscribing" enquanto o KurrentDB estava fora e "Subscribed to" depois:

```sh
kedgr logs credit-check -e dev
```

**Remover tudo.** Isto apaga também os eventos. O `--dry-run` mostra o plano antes:

```sh
kedgr destroy -e dev --confirm loan-application/dev --volumes --allow-recreate --tunnel --dry-run
kedgr destroy -e dev --confirm loan-application/dev --volumes --allow-recreate --tunnel
```

::: details Mais fundo: o ambiente `prod`
O `kedgr.prod.yml` diz `protected: true` e mais nada. O agente de um ambiente protegido só aceita uma imagem pelo digest,
como `sha256:4f2a…`. Uma tag pode passar a apontar para outra imagem depois, um digest não. Se você digita uma tag, a CLI
procura o digest dela, mostra para você e pergunta antes do deploy. O arquivo não tem `hostnames` nem `ingress`, então,
do jeito que está, ninguém de fora do servidor consegue abrir a aplicação web ali. Copie essas duas partes do
`kedgr.dev.yml` e dê a elas um endereço próprio.
:::

<div class="deeper">

**Para ir mais fundo:** o [guia do Kedgr](https://github.com/fredimachado/kedgr/blob/main/docs/user-guide.md) cobre todos
os comandos. A página [Publique com o Kedgr](https://fredimachado.github.io/NCafe/pt-BR/run/kedgr) do NCafe mostra um
manifesto maior, com senhas, logins na frente das páginas de administração e telemetria.

</div>
