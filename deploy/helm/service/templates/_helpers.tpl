{{- define "svc.name" -}}{{ .Values.nameOverride | default .Release.Name | trunc 63 | trimSuffix "-" }}{{- end -}}
{{- define "svc.labels" -}}
app.kubernetes.io/name: {{ include "svc.name" . }}
app.kubernetes.io/part-of: agentready
{{- end -}}
