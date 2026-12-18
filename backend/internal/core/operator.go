package core

import (
	"errors"
	"net/mail"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	varCloudProcessor  = "OVC_CLOUD_PROCESSOR"
	varMailProcessor   = "OVC_MAIL_PROCESSOR"
	varPublishOperator = "OVC_PUBLISH_OPERATOR"
	varOperatorAddress = "OVC_OPERATOR_ADDRESS"
	varOperatorName    = "OVC_OPERATOR_NAME"
	varOperatorEmail   = "OVC_OPERATOR_EMAIL"

	maximumOperatorNameRunes  = 200
	maximumOperatorEmailBytes = 254
)

type Operator struct {
	name  string
	email string
}

func NewOperator(name string, email string) (Operator, error) {
	var problems []error
	trimmedName := strings.TrimSpace(name)
	if !validOperatorName(trimmedName) {
		problems = append(problems, &SettingsError{
			Variable: varOperatorName,
			Problem:  "is required and must be 1 to 200 characters of valid UTF-8 with no control, format, line or paragraph separator characters",
		})
	}
	trimmedEmail := strings.TrimSpace(email)
	if !validOperatorEmail(trimmedEmail) {
		problems = append(problems, &SettingsError{
			Variable: varOperatorEmail,
			Problem:  "is required and must be one plain email address of at most 254 bytes, with no display name",
		})
	}
	if len(problems) > 0 {
		return Operator{}, errors.Join(problems...)
	}
	return Operator{name: trimmedName, email: trimmedEmail}, nil
}

func (o Operator) Name() string {
	return o.name
}

func (o Operator) Email() string {
	return o.email
}

func (o Operator) IsZero() bool {
	return o.name == "" || o.email == ""
}

func validOperatorName(name string) bool {
	if name == "" || !utf8.ValidString(name) || utf8.RuneCountInString(name) > maximumOperatorNameRunes {
		return false
	}
	for _, character := range name {
		if unicode.Is(unicode.Cc, character) || unicode.Is(unicode.Cf, character) ||
			unicode.Is(unicode.Zl, character) || unicode.Is(unicode.Zp, character) {
			return false
		}
	}
	return true
}

func validOperatorEmail(email string) bool {
	if email == "" || len(email) > maximumOperatorEmailBytes || strings.ContainsAny(email, "\r\n") {
		return false
	}
	address, err := mail.ParseAddress(email)
	return err == nil && address.Name == "" && address.Address == email
}

func operatorFrom(lookup Lookup) (Operator, error) {
	name, _ := lookup(varOperatorName)
	email, _ := lookup(varOperatorEmail)
	return NewOperator(name, email)
}

type PublicOperator struct {
	cloud, mail string
	contact     Operator
	address     string
}

func (p PublicOperator) Cloud() string     { return p.cloud }
func (p PublicOperator) Mail() string      { return p.mail }
func (p PublicOperator) Contact() Operator { return p.contact }
func (p PublicOperator) Address() string   { return p.address }

func publicOperatorFrom(lookup Lookup) (PublicOperator, error) {
	enabled, err := boolOr(lookup, varPublishOperator, false, "true", "false")
	if err != nil || !enabled {
		return PublicOperator{}, err
	}
	name, _ := lookup(varOperatorName)
	email, _ := lookup(varOperatorEmail)
	address, _ := lookup(varOperatorAddress)
	cloud, _ := lookup(varCloudProcessor)
	mail, _ := lookup(varMailProcessor)
	return NewPublicOperator(name, email, address, cloud, mail)
}

func NewPublicOperator(name, email, address, cloud, mail string) (PublicOperator, error) {
	contact, err := NewOperator(name, email)
	if err != nil {
		return PublicOperator{}, err
	}
	address = strings.TrimSpace(address)
	if address == "REPLACE_WITH_PUBLIC_ADDRESS" || !validOperatorName(address) {
		return PublicOperator{}, &SettingsError{Variable: varOperatorAddress, Problem: "must be a nonempty single line of at most 200 characters"}
	}
	cloud, mail = strings.TrimSpace(cloud), strings.TrimSpace(mail)
	for key, value := range map[string]string{varCloudProcessor: cloud, varMailProcessor: mail} {
		if !validOperatorName(value) || strings.HasPrefix(value, "REPLACE_") {
			return PublicOperator{}, &SettingsError{Variable: key, Problem: "provide a public name and address on one line"}
		}
	}
	return PublicOperator{contact: contact, address: address, cloud: cloud, mail: mail}, nil
}
