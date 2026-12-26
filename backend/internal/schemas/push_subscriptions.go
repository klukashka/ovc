package schemas

type WebPush struct {
	PublicKey string `json:"public_key"`
}

type PushSubscriptionKeys struct {
	P256DH string `json:"p256dh"`
	Auth   string `json:"auth"`
}

type PushSubscriptionRequest struct {
	Endpoint string               `json:"endpoint"`
	Keys     PushSubscriptionKeys `json:"keys"`
}

type PushSubscriptionStatus struct {
	Subscribed bool `json:"subscribed"`
}
