# Technology Graph

```meta
rating: adopted
related: [".devbook/arc42/04-solution-strategy.md#technology-choices", ".devbook/arc42/07-deployment-view.md", ".devbook/arc42/09-architecture-decisions.md", ".devbook/domain/devbook/features.md#technology-view", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md"]
```

> The root view of `.devbook/tech`: which technologies this project is built with,
> how they layer on each other, and how mature each choice is. The layer files
> below hold the chapters.

```mermaid
flowchart TD
    Tooling["tooling.md"] -->|depends on| Shared["shared.md"]
    Tooling --> AiDev["ai-development.md"]
    AiDev --> Shared
    Testing["testing.md"] --> Shared
    Testing --> Desktop["desktop.md"]
    Ide["ide.md"] --> Shared
    Cloud["cloud.md"] --> Shared
    Mobile["mobile.md"] --> Cloud
    Mobile <--> Shared
    Desktop <--> Shared
```

Bootstrap is over for most of the stack. The shared runtimes and frameworks, the
desktop channel, the testing layer, and everything that builds and governs the
repository are in daily use and `adopted`.

These are still `candidate`:

- the Visual Studio channel (`Visual Studio Extensibility` and `WPF`) and the
  VS Code webview UI;
- `Azure Web PubSub` and `Azure Notification Hubs`, the realtime nudge to the
  desktops and the phone;
- `Firebase Cloud Messaging`, the push transport behind the hub;
- `Xamarin.Firebase.Messaging`, its binding on the phone;
- the `Anthropic Claude Platform` and the `GitHub Copilot Usage APIs`, the two
  sources of measured AI usage.

Three things sit at `trial`:

- the Azure tier the sync service runs on, provisioned and deployed by hand, not yet through its workflow or in real use;
- the unattended schedules;
- the inventory scripts that check this graph's package versions.

## Layers

| Layer | File | Covers |
|---|---|---|
| Shared | [`shared.md`](shared.md) | Formats, languages, runtimes, and the frameworks and packages used by more than one channel |
| Desktop | [`desktop.md`](desktop.md) | The canonical local-first Windows client |
| IDE | [`ide.md`](ide.md) | VS Code and Visual Studio extensions |
| Mobile | [`mobile.md`](mobile.md) | The Android capture-and-review client |
| Cloud | [`cloud.md`](cloud.md) | The thin Azure sync service and the managed AI service the product calls |
| Testing | [`testing.md`](testing.md) | Test frameworks, runners, and end-to-end validation |
| AI development | [`ai-development.md`](ai-development.md) | The agent harnesses, protocols, and file conventions this repository is built *with* |
| Tooling | [`tooling.md`](tooling.md) | Build, packaging, CI/CD, deployment, and governance tooling |

The table is in reading order: `shared.md` first, `tooling.md` last, and the layers
between them by name.

## Graph

The application reads this metadata into the
[Technology view](../domain/devbook/features.md#technology-view) of its Devbook
pane. One tab bar switches between five views over the same graph:

- **Overview** tables every technology with its measures.
- **Dependencies** follows one technology's edges hop by hop.
- **Complexity** places each technology by how many use it against how much sits
  under it.
- **Clusters** opens the stack layer file by layer file.
- **Type lenses** reads one technology through the section its type chooses.

The application computes every measure from `depends-on`: used by, what breaks if
it changes, what it rests on, its depth, and a complexity band.

It colours a technology by its type's family and draws it hollow until it is
`adopted`, so the ladder position never rests on colour. Every pointer view has a
list or table companion the keyboard operates. A person changes a rating from
the inspector, which writes it back to the technology's chapter.

The Mermaid graph below is the portable fallback for reading this file without
the application. Its edges point from a technology to what it sits on, mirroring
each chapter's `depends-on` field.

<details>
<summary>Mermaid source graph</summary>
```mermaid
flowchart LR
    subgraph Legend["Status legend"]
        CandidateLegend["candidate"]:::candidate
        TrialLegend["trial"]:::trial
        AdoptedLegend["adopted"]:::adopted
        HoldLegend["hold"]:::hold
        FoundationLegend["foundation / external"]:::foundation
    end

    subgraph Foundations["Foundations"]
        Windows["Windows"]:::adopted
        Android["Android"]:::adopted
        JavaJdk["Java JDK"]:::adopted
        GitHubPlatform["GitHub Platform"]:::adopted
        Anthropic["Anthropic Claude Platform"]:::candidate
        AzureMaps["Azure Maps"]:::candidate
        Cosmos["Azure Cosmos DB"]:::trial
        KeyVault["Azure Key Vault"]:::trial
        AzureMonitor["Azure Monitor"]:::trial
        FCM["Firebase Cloud Messaging"]:::candidate
        Git["Git"]:::adopted
        PowerShell["PowerShell"]:::adopted
        AzureCli["Azure CLI"]:::adopted
        ClaudeCode["Claude Code"]:::adopted
        YAML["YAML"]:::adopted
        Markdown["Markdown"]:::adopted
        JSON["JSON"]:::adopted
        DotNet[".NET Runtime"]:::adopted
        NodeJS["Node.js"]:::adopted
    end

    subgraph Shared["Shared technologies"]
        Mermaid["Mermaid"]:::adopted
        CSharp["C# Language"]:::adopted
        TypeScript["TypeScript"]:::adopted
        AspNetCore["ASP.NET Core"]:::adopted
        RazorComponents["Razor Components"]:::adopted
        BlazorServer["Blazor Server"]:::adopted
        MAUI[".NET MAUI"]:::adopted
        BlazorHybrid["Blazor Hybrid"]:::adopted
        Aspire[".NET Aspire"]:::adopted
        Otel["OpenTelemetry"]:::adopted
        Sqlite["SQLite"]:::adopted
        DataSqlite["Microsoft.Data.Sqlite"]:::adopted
        MexDi["Microsoft.Extensions.DependencyInjection"]:::adopted
        MexHttp["Microsoft.Extensions.Http"]:::adopted
        MexResilience["Microsoft.Extensions.Http.Resilience"]:::adopted
        MexDiscovery["Microsoft.Extensions.ServiceDiscovery"]:::adopted
        MexLogging["Microsoft.Extensions.Logging"]:::adopted
        Polly["Polly"]:::adopted
        JSdotNetDomain["JSdotNet Domain Packages"]:::adopted
        YamlDotNet["YamlDotNet"]:::hold
        CopilotUsage["GitHub Copilot Usage APIs"]:::candidate
    end

    subgraph ProductChannels["Product channels"]
        direction TB

        subgraph Desktop["Desktop - local-first Windows client"]
            WinAppSDK["Windows App SDK"]:::adopted
            WinUI["WinUI 3"]:::adopted
            WebView2["WebView2"]:::adopted
            Leaflet["Leaflet"]:::candidate
            ProtectedData["System.Security.Cryptography.ProtectedData"]:::adopted
            McpSdk["Model Context Protocol C# SDK"]:::adopted
            Roslyn["Microsoft.CodeAnalysis.CSharp"]:::adopted
            GhCli["GitHub CLI"]:::adopted
            MSIX["MSIX Packaging"]:::adopted
            AppInstaller["App Installer (.appinstaller)"]:::adopted
        end

        subgraph Mobile["Mobile - Android capture and review"]
            SkiaSharp["SkiaSharp"]:::adopted
            MediaRecorder["Android MediaRecorder"]:::adopted
            FirebaseMessaging["Xamarin.Firebase.Messaging"]:::candidate
            AndroidTools["Android SDK Build Tools"]:::adopted
            APK["APK Packaging"]:::adopted
        end

        subgraph IDE["IDE - editor extensions"]
            VSCodeApi["VS Code Extension API"]:::adopted
            Webview["VS Code Webview UI"]:::candidate
            VSSDK["Visual Studio Extensibility"]:::candidate
            WPF["WPF"]:::candidate
        end

        subgraph Cloud["Cloud - Azure services"]
            MinimalApis["ASP.NET Core Minimal APIs"]:::adopted
            JwtBearer["Microsoft.AspNetCore.Authentication.JwtBearer"]:::adopted
            JsonWebTokens["Microsoft.IdentityModel.JsonWebTokens"]:::adopted
            OpenApi["Microsoft.AspNetCore.OpenApi"]:::adopted
            Scalar["Scalar.AspNetCore"]:::adopted
            AzureIdentity["Azure.Identity"]:::adopted
            BlobStorage["Azure Blob Storage"]:::trial
            ACA["Azure Container Apps"]:::trial
            WebPubSub["Azure Web PubSub"]:::candidate
            NotificationHubs["Azure Notification Hubs"]:::candidate
        end
    end

    subgraph Testing["Testing and validation"]
        XUnit["xUnit v3"]:::adopted
        MTP["Microsoft.Testing.Platform"]:::adopted
        TestSdk["Microsoft.NET.Test.Sdk"]:::adopted
        VsRunner["xunit.runner.visualstudio"]:::adopted
        TrxReport["Microsoft.Testing.Extensions.TrxReport"]:::adopted
        CodeCoverage["Microsoft.Testing.Extensions.CodeCoverage"]:::adopted
        MvcTesting["Microsoft.AspNetCore.Mvc.Testing"]:::adopted
        FakeTime["Microsoft.Extensions.TimeProvider.Testing"]:::adopted
        BUnit["bUnit"]:::adopted
        Playwright["Playwright"]:::adopted
    end

    subgraph AiDev["AI-assisted development"]
        Plugins["Claude Code Plugins"]:::adopted
        Skills["Agent Skills"]:::adopted
        AspireSkills["Aspire Agent Skills"]:::adopted
        DotNetSkills[".NET Agent Skills"]:::adopted
        Subagents["Subagents"]:::adopted
        MCP["Model Context Protocol Servers"]:::adopted
        DeliveryEngine["Delivery Engine"]:::adopted
        DeliverySchedule["Delivery Schedule"]:::trial
        Surfaces["Delivery Surfaces"]:::adopted
        BacklogTools["Backlog Tools Plugin"]:::adopted
        InstructionFiles["Repository Instruction Files"]:::adopted
        Hooks["Claude Code Hooks"]:::adopted
        DevbookPlugin["Devbook Plugin"]:::adopted
        DevbookConfig["Devbook Config"]:::adopted
        DevbookProcedures["Devbook Procedures"]:::retired
    end

    subgraph Tooling["Build and governance tooling"]
        DotNetSdk[".NET SDK"]:::adopted
        MSBuild["MSBuild"]:::adopted
        MauiWorkloads[".NET MAUI Workloads"]:::adopted
        NuGet["NuGet"]:::adopted
        CPM["Central Package Management"]:::adopted
        Npm["npm"]:::adopted
        Bicep["Bicep"]:::adopted
        Azd["Azure Developer CLI"]:::adopted
        AspireCli["Aspire CLI"]:::adopted
        Actions["GitHub Actions"]:::adopted
        CodeQL["CodeQL"]:::adopted
        Dependabot["Dependabot"]:::adopted
        KnowledgeMeta["devbook-meta Generator"]:::adopted
        DevbookTech["devbook-tech Inventory Scripts"]:::trial
        DbWriter["Devbook Database Writer"]:::adopted
        C4Hero["c4hero"]:::adopted
        Archify["Archify"]:::retired
        Ajv["Ajv"]:::retired
        SimpleIcons["simple-icons"]:::retired
    end

    Mermaid --> Markdown
    CSharp --> DotNet
    TypeScript --> NodeJS
    AspNetCore --> DotNet
    AspNetCore --> CSharp
    RazorComponents --> AspNetCore
    RazorComponents --> CSharp
    BlazorServer --> RazorComponents
    BlazorServer --> AspNetCore
    MAUI --> WinUI
    MAUI --> Android
    MAUI --> CSharp
    BlazorHybrid --> MAUI
    BlazorHybrid --> RazorComponents
    Aspire --> AspNetCore
    Aspire --> CSharp
    Otel --> DotNet
    Sqlite --> Markdown
    DataSqlite --> Sqlite
    DataSqlite --> DotNet
    MexDi --> DotNet
    MexHttp --> DotNet
    MexResilience --> MexHttp
    MexDiscovery --> Aspire
    MexLogging --> DotNet
    Polly --> DotNet
    JSdotNetDomain --> DotNet
    YamlDotNet --> DotNet
    CopilotUsage --> GitHubPlatform

    WinAppSDK --> Windows
    WinAppSDK --> DotNet
    WinUI --> WinAppSDK
    WinUI --> CSharp
    WebView2 --> WinAppSDK
    Leaflet --> WebView2
    ProtectedData --> Windows
    ProtectedData --> DotNet
    McpSdk --> AspNetCore
    McpSdk --> DotNet
    Roslyn --> DotNet
    GhCli --> GitHubPlatform
    MSIX --> WinAppSDK
    AppInstaller --> MSIX

    SkiaSharp --> DotNet
    MediaRecorder --> Android
    FirebaseMessaging --> Android
    FirebaseMessaging --> FCM
    AndroidTools --> Android
    AndroidTools --> JavaJdk
    APK --> Android
    APK --> AndroidTools

    VSCodeApi --> TypeScript
    VSCodeApi --> NodeJS
    Webview --> VSCodeApi
    VSSDK --> CSharp
    WPF --> VSSDK
    WPF --> DotNet

    MinimalApis --> AspNetCore
    MinimalApis --> CSharp
    JwtBearer --> AspNetCore
    JsonWebTokens --> DotNet
    OpenApi --> AspNetCore
    Scalar --> OpenApi
    AzureIdentity --> DotNet
    ACA --> MinimalApis
    BlobStorage --> MinimalApis
    WebPubSub --> MinimalApis
    NotificationHubs --> MinimalApis
    NotificationHubs --> FCM

    XUnit --> DotNet
    XUnit --> CSharp
    MTP --> XUnit
    TestSdk --> MTP
    VsRunner --> XUnit
    TrxReport --> MTP
    CodeCoverage --> MTP
    MvcTesting --> AspNetCore
    MvcTesting --> XUnit
    FakeTime --> DotNet
    BUnit --> RazorComponents
    BUnit --> XUnit
    Playwright --> BlazorServer
    Playwright --> WebView2

    Plugins --> ClaudeCode
    Skills --> Plugins
    Skills --> Markdown
    Skills --> YAML
    AspireSkills --> Plugins
    AspireSkills --> AspireCli
    DotNetSkills --> Plugins
    DotNetSkills --> DotNetSdk
    Subagents --> Plugins
    MCP --> ClaudeCode
    DeliveryEngine --> Plugins
    DeliverySchedule --> DeliveryEngine
    DeliverySchedule --> ClaudeCode
    Surfaces --> MCP
    Surfaces --> DeliveryEngine
    BacklogTools --> Plugins
    BacklogTools --> Skills
    BacklogTools --> Hooks
    InstructionFiles --> Markdown
    Hooks --> ClaudeCode
    DevbookPlugin --> Plugins
    DevbookPlugin --> Skills
    DevbookPlugin --> NodeJS
    DevbookConfig --> Plugins
    DevbookConfig --> JSON
    DevbookProcedures --> Plugins
    DevbookProcedures --> Skills

    DotNetSdk --> DotNet
    MSBuild --> DotNetSdk
    MauiWorkloads --> DotNetSdk
    MauiWorkloads --> MAUI
    NuGet --> DotNetSdk
    CPM --> NuGet
    Npm --> NodeJS
    Bicep --> AzureCli
    Azd --> Bicep
    AspireCli --> Aspire
    Actions --> GitHubPlatform
    CodeQL --> Actions
    Dependabot --> GitHubPlatform
    KnowledgeMeta --> NodeJS
    KnowledgeMeta --> JSON
    KnowledgeMeta --> DevbookPlugin
    DevbookTech --> NodeJS
    DevbookTech --> JSON
    DevbookTech --> DevbookPlugin
    DbWriter --> NodeJS
    DbWriter --> Sqlite
    C4Hero --> NodeJS
    Archify --> NodeJS
    Archify --> Mermaid
    Ajv --> Archify
    Ajv --> JSON
    SimpleIcons --> Archify

    classDef adopted fill:#1f6f4a,stroke:#9be7c3,color:#fff,stroke-width:2px
    classDef candidate fill:#2b3245,stroke:#8aa4ff,color:#fff,stroke-width:1.5px
    classDef trial fill:#2b4a45,stroke:#8ae0d4,color:#fff,stroke-width:1.5px
    classDef hold fill:#4a2b2b,stroke:#ffa8a8,color:#fff,stroke-width:1.5px
    classDef retired fill:#2e2e2e,stroke:#9a9a9a,color:#ccc,stroke-width:1px,stroke-dasharray:4 3
    classDef foundation fill:#3a2f14,stroke:#ffd166,color:#fff,stroke-width:1.5px
```

</details>

Nodes without an outgoing edge are foundations, with nothing below them in this
project. They fall into five groups:

- the three text formats: `Markdown`, `JSON`, `YAML`;
- the two base runtimes: `.NET Runtime`, `Node.js`;
- the two operating systems and the JDK: `Windows`, `Android`, `Java JDK`;
- the external services: `GitHub Platform`, `Anthropic Claude Platform`,
  `Azure Maps`, `Azure Cosmos DB`, `Azure Key Vault`, `Azure Monitor`,
  `Firebase Cloud Messaging`;
- the four host-level tools: `Git`, `PowerShell`, `Azure CLI`, `Claude Code`.

## Status ladder

| Rating | Meaning |
|---|---|
| `candidate` | Named as the intended choice, not yet validated by real use |
| `trial` | Being tried out in a limited, reversible way |
| `adopted` | In active use and the default choice for its role |
| `hold` | Kept but no longer expanded; avoid new usage |
| `retired` | No longer used; kept for history |

The ladder and each chapter's `version` are this repository's technology policy.
No bounded context keeps a baseline beside them (local ADR 0085 §1):

- **An approved version** is the chapter's `version`: the one the repository
  builds on, or the one it moves to next.
- **A deprecation** is `hold`: kept, with nothing new built on it. The chapter
  names what replaces it and links the decision record. `retired` ends it.

Repositories reads these ratings from every registered repository's
devbook for its
[portfolio technology adoption](../domain/repositories/features.md#portfolio-technology-adoption).

## How to read and extend this graph

- Each `## <Technology>` chapter in a layer file is one node. Its `depends-on`
  list, in `<path>#<heading-slug>` references, is its outgoing edges.
- A technology is documented **once**, in the layer that owns it. Anything used
  by two or more channels moves to `shared.md`.
- Rationale lives in `.devbook/arc42`. Chapters here link to it with `related`.
- When a node or edge changes, update the Mermaid graph in the same change and
  run `node .devbook/_tools/devbook-meta/build.mjs --check`.
- The Technology view needs no editing of its own. The app reads the technologies
  and edges from the layer files, so it draws the same graph with or without the
  devbook database (local ADR 0089 §1).

Full authoring rules: `.agents/rules/devbook-tech.md`.

## Open questions

- Mobile's shape has no ADR. `Backlog.Mobile` is .NET MAUI with Blazor Hybrid: its
  `MainPage` hosts a `BlazorWebView` over `Backlog.Mobile.UI`. Desktop's shape is
  in [ADR 0098 §1](../arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md).
- `YamlDotNet` is pinned only past an advisory: no project references it, and
  it arrives transitively through the Aspire AppHost, so its central entry exists
  to let transitive pinning
  ([Central Package Management](tooling.md#central-package-management)) lift it
  to 18.1.2.
- The Visual Studio channel has no project yet, so `Visual Studio Extensibility`
  and `WPF` remain named intentions.
