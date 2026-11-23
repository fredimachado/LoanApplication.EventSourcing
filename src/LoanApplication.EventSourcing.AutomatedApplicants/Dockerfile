# Build from the repository root: docker build -f src/LoanApplication.EventSourcing.AutomatedApplicants/Dockerfile .
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
ARG BUILD_CONFIGURATION=Release
WORKDIR /src

COPY ["src/LoanApplication.EventSourcing.ServiceDefaults/LoanApplication.EventSourcing.ServiceDefaults.csproj", "src/LoanApplication.EventSourcing.ServiceDefaults/"]
COPY ["src/LoanApplication.EventSourcing.Shared/LoanApplication.EventSourcing.Shared.csproj", "src/LoanApplication.EventSourcing.Shared/"]
COPY ["src/LoanApplication.EventSourcing.AutomatedApplicants/LoanApplication.EventSourcing.AutomatedApplicants.csproj", "src/LoanApplication.EventSourcing.AutomatedApplicants/"]
RUN dotnet restore "src/LoanApplication.EventSourcing.AutomatedApplicants/LoanApplication.EventSourcing.AutomatedApplicants.csproj"

COPY ["src/LoanApplication.EventSourcing.ServiceDefaults/", "src/LoanApplication.EventSourcing.ServiceDefaults/"]
COPY ["src/LoanApplication.EventSourcing.Shared/", "src/LoanApplication.EventSourcing.Shared/"]
COPY ["src/LoanApplication.EventSourcing.AutomatedApplicants/", "src/LoanApplication.EventSourcing.AutomatedApplicants/"]
RUN dotnet publish "src/LoanApplication.EventSourcing.AutomatedApplicants/LoanApplication.EventSourcing.AutomatedApplicants.csproj" \
    -c "$BUILD_CONFIGURATION" -o /app/publish --no-restore -p:UseAppHost=false

# ServiceDefaults references ASP.NET Core even in this one-shot job.
FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS final
WORKDIR /app
USER $APP_UID
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "LoanApplication.EventSourcing.AutomatedApplicants.dll"]
