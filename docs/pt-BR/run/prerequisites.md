# O que instalar

::: tip Em resumo
Você precisa de duas ferramentas para rodar o exemplo: o SDK do .NET 11 e o Docker. O Git baixa o código. A CLI do
Aspire oferece comandos mais curtos, e o Node.js só serve para alterar esta documentação. Esta página diz para que serve
cada uma, como instalar e como conferir se funciona.
:::

## As ferramentas num relance {#the-tools-at-a-glance}

| Ferramenta | Versão | Precisa? | Para que o exemplo a usa |
|---|---|---|---|
| [SDK do .NET](#net-sdk) | 11 | Sim | Compila e roda os quatro programas e o AppHost |
| [Docker](#docker) | Qualquer versão atual | Sim | Roda o KurrentDB |
| [Git](#git) | Qualquer versão atual | Para obter o código | Baixa o repositório |
| [CLI do Aspire](#aspire-cli) | 17 | Opcional | Sobe, para e controla tudo com comandos curtos |
| [Node.js](#node-js) | 24 | Só para a documentação | Gera este site e os livros em PDF |

Você não instala o KurrentDB. Ele roda num contêiner, que é baixado na primeira vez que você sobe o exemplo.

Um editor é opcional. Visual Studio, Visual Studio Code e JetBrains Rider abrem o arquivo da solução,
`LoanApplication.EventSourcing.slnx`.

## SDK do .NET {#net-sdk}

O [SDK do .NET](https://learn.microsoft.com/dotnet/core/sdk) é o conjunto de ferramentas que compila e roda código C#.
Os projetos do exemplo usam o .NET 11, então um SDK mais antigo não consegue compilá-los. O repositório não tem um
arquivo `global.json`, ou seja, não pede uma versão específica do SDK. Qualquer SDK do .NET 11 serve.

Instale pela [página de download do .NET 11](https://dotnet.microsoft.com/download/dotnet/11.0). Depois confira:

```sh
dotnet --list-sdks
```

Você deve ver uma linha que começa com `11.0.`.

### Confie no certificado de desenvolvimento {#trust-the-development-certificate}

A aplicação web e o painel do Aspire usam endereços `https`, mesmo na sua máquina. O .NET cria um certificado para isso,
e o navegador mostra um aviso até você confiar nele:

```sh
dotnet dev-certs https --trust
```

Você faz isso uma vez por máquina. A página da Microsoft sobre o
[dotnet dev-certs](https://learn.microsoft.com/dotnet/core/tools/dotnet-dev-certs) traz os detalhes de cada sistema
operacional.

## Docker {#docker}

Um [contêiner](https://docs.docker.com/get-started/docker-overview/) é um programa empacotado que roda separado do resto
da sua máquina, com tudo de que precisa dentro dele. O [Docker](https://www.docker.com/) roda contêineres. O exemplo tem
um: o KurrentDB, o banco de dados que guarda os eventos. Os quatro programas rodam direto na sua máquina, como programas
.NET comuns.

No Windows e no macOS, instale o [Docker Desktop](https://docs.docker.com/desktop/). No Linux, você pode instalar o
[Docker Engine](https://docs.docker.com/engine/install/). Depois confira se o Docker está instalado e rodando:

```sh
docker --version
docker info
```

O `docker info` mostra detalhes do engine. Se ele mostrar um erro, inicie o Docker Desktop ou o serviço do Docker e tente
de novo. Estar instalado não basta. O Docker precisa estar rodando antes de você subir o exemplo.

::: info Podman em vez de Docker
O Aspire também funciona com o [Podman](https://podman.io/). Defina a variável de ambiente `ASPIRE_CONTAINER_RUNTIME`
como `podman`. A documentação do Aspire pede que você instale só um runtime de contêineres. Onde estas páginas usam um
comando `docker`, use o mesmo comando com `podman`.
:::

## Git {#git}

O [Git](https://git-scm.com/) guarda o histórico do código e o baixa do GitHub. Instale pela
[página de download do Git](https://git-scm.com/downloads). No Windows, ele traz o Git Bash, um terminal que roda os
comandos Bash deste site.

Confira e depois baixe o exemplo:

```sh
git --version
git clone https://github.com/fredimachado/LoanApplication.EventSourcing.git
cd LoanApplication.EventSourcing
```

Rode todos os comandos das próximas páginas a partir desta pasta, a raiz do repositório, a menos que a página diga outra
coisa.

## CLI do Aspire {#aspire-cli}

O [Aspire](https://aspire.dev/) é um conjunto de ferramentas para rodar, na sua própria máquina, uma aplicação feita de
vários programas. As partes de que o exemplo precisa vêm em pacotes que o `dotnet` baixa, então o exemplo roda sem a CLI
do Aspire.

Mesmo assim, vale a pena ter a CLI. Ela sobe o exemplo em segundo plano, para tudo depois e consegue parar ou iniciar um
programa de cada vez, o que [Quebre você mesmo](/pt-BR/run/break-it) usa. Instale com o script oficial:

::: code-group
```powershell [PowerShell]
irm https://aspire.dev/install.ps1 | iex
```
```sh [Bash]
curl -sSL https://aspire.dev/install.sh | bash
```
:::

A [página de instalação](https://aspire.dev/get-started/install-cli/) lista outros jeitos. Depois confira, num terminal
novo se o comando não for encontrado:

```sh
aspire --version
```

O exemplo usa o Aspire 17, então a versão deve começar com `17`.

## Node.js {#node-js}

Você pode pular este, a menos que queira alterar este site. O [Node.js](https://nodejs.org/) roda JavaScript fora do
navegador, e o site e os livros em PDF são gerados com ele. Os workflows do repositório no GitHub usam o Node.js 24. O
JavaScript da própria aplicação web não precisa de compilação nem de Node.js.

```sh
node --version
```

[Edite este site](/pt-BR/contributing/docs) diz como gerar o site depois que o Node.js estiver instalado.

<div class="deeper">

**Para ir mais fundo:** [Rode com o Aspire](/pt-BR/run/aspire) sobe tudo com um comando.
[Stack de tecnologia](/pt-BR/reference/tech-stack) lista cada biblioteca e versão que o exemplo usa.

</div>

## Saiba mais {#learn-more}

- Microsoft, [.NET SDK overview](https://learn.microsoft.com/dotnet/core/sdk)
- Docker, [Get Docker](https://docs.docker.com/get-started/get-docker/)
- Aspire, [Prerequisites](https://aspire.dev/get-started/prerequisites/)
