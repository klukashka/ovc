package api

import (
	"context"
	"net/http"
)

type publicOperatorOutput struct {
	Cache string `header:"Cache-Control"`
	Body  struct {
		Cloud   string `json:"cloud"`
		Mail    string `json:"mail"`
		Name    string `json:"name"`
		Email   string `json:"email"`
		Address string `json:"address"`
	}
}

func (r *router) registerLegalOperator() {
	register(r, operation("legal-operator", http.MethodGet, "/api/v1/legal/operator"), AudiencePublic,
		func(_ context.Context, _ *struct{}) (*publicOperatorOutput, error) {
			result := &publicOperatorOutput{Cache: "no-store"}
			result.Body.Cloud = r.operator.Cloud()
			result.Body.Mail = r.operator.Mail()
			result.Body.Name = r.operator.Contact().Name()
			result.Body.Email = r.operator.Contact().Email()
			result.Body.Address = r.operator.Address()
			return result, nil
		})
}
